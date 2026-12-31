package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.catalog.dto.CouponUpsertRequest;
import com.homestay.catalog.dto.PropertyUpsertRequest;
import com.homestay.catalog.dto.UnitUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.pricing.service.AdminTaxRuleService;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.dto.TaxRuleUpsertRequest;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.AdminCouponService;
import com.homestay.catalog.service.AdminMediaService;
import com.homestay.catalog.service.AdminPropertyService;
import com.homestay.catalog.service.AdminUnitService;

class AdminCatalogValidationTest {

	@Test
	void unitHierarchyRejectsCrossPropertyParentAndInvalidCapacity() {
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		AdminUnitService unitService = new AdminUnitService(unitRepo, propRepo, new AdminAuditLogger());

		UUID propA = UUID.randomUUID();
		UUID propB = UUID.randomUUID();
		UUID villaInPropB = UUID.randomUUID();
		UUID actorId = UUID.randomUUID();

		when(propRepo.existsById(propA)).thenReturn(true);
		UnitEntity parentB = new UnitEntity();
		parentB.setId(villaInPropB);
		parentB.setPropertyId(propB);
		parentB.setUnitType(UnitType.ENTIRE_VILLA);
		when(unitRepo.findById(villaInPropB)).thenReturn(Optional.of(parentB));

		var crossPropRoom = new UnitUpsertRequest(
				villaInPropB, "Room 1", UnitType.ROOM, 2, 3,
				new BigDecimal("4000"), new BigDecimal("5000"), new BigDecimal("1000"));
		assertThatThrownBy(() -> unitService.create(propA, crossPropRoom, actorId))
				.isInstanceOf(BadRequestException.class);

		var villaWithParent = new UnitUpsertRequest(
				villaInPropB, "Villa", UnitType.ENTIRE_VILLA, 4, 8,
				new BigDecimal("15000"), new BigDecimal("18000"), new BigDecimal("1500"));
		assertThatThrownBy(() -> unitService.create(propA, villaWithParent, actorId))
				.isInstanceOf(BadRequestException.class);

		var badCapacity = new UnitUpsertRequest(
				null, "Villa", UnitType.ENTIRE_VILLA, 8, 4,
				new BigDecimal("15000"), new BigDecimal("18000"), new BigDecimal("1500"));
		assertThatThrownBy(() -> unitService.create(propA, badCapacity, actorId))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void propertyRequiresGstinWhenRegisteredAndOwnerRole() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		AdminPropertyService propService = new AdminPropertyService(
				propRepo, userRepo, mock(PropertyCaretakerRepository.class), new AdminAuditLogger());

		UUID ownerId = UUID.randomUUID();
		UserEntity owner = new UserEntity();
		owner.setId(ownerId);
		owner.setRole(UserRole.OWNER);
		owner.setActive(true);
		when(userRepo.findById(ownerId)).thenReturn(Optional.of(owner));

		var missingGstin = new PropertyUpsertRequest(
				ownerId, "Villa Sol", "villa-sol", "Lonavala", "Maharashtra", "Plot 12",
				null, null, true, "", new BigDecimal("25.00"), new BigDecimal("5000.00"),
				List.of("Pool"), Map.of());
		assertThatThrownBy(() -> propService.create(missingGstin, UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void couponAndTaxRuleValidateBoundsAndOverlaps() {
		AdminCouponService couponService = new AdminCouponService(mock(CouponRepository.class), new AdminAuditLogger());
		Instant now = Instant.now();
		var badPct = new CouponUpsertRequest(
				"SAVE200", DiscountType.PERCENTAGE, new BigDecimal("120.00"), null,
				BigDecimal.ZERO, now, now.plus(5, ChronoUnit.DAYS), 10);
		assertThatThrownBy(() -> couponService.create(badPct, UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		TaxRuleRepository taxRepo = mock(TaxRuleRepository.class);
		AdminTaxRuleService taxService = new AdminTaxRuleService(taxRepo, new AdminAuditLogger());
		when(taxRepo.findOverlappingSlabs(any(), any(), any(), any()))
				.thenReturn(List.of(new TaxRuleEntity()));
		var overlap = new TaxRuleUpsertRequest(
				new BigDecimal("1000.00"), new BigDecimal("7500.00"), new BigDecimal("12.00"),
				LocalDate.of(2026, 4, 1), null, "Mid slab");
		assertThatThrownBy(() -> taxService.create(overlap, UUID.randomUUID()))
				.isInstanceOf(ConflictException.class);
	}

	@Test
	void mediaFormatDetectorValidatesImageMagicBytes() {
		byte[] png = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
		assertThat(AdminMediaService.detectFormat(png).contentType()).isEqualTo("image/png");

		byte[] htmlPayload = "<script>alert(1)</script>".getBytes();
		assertThatThrownBy(() -> AdminMediaService.detectFormat(htmlPayload))
				.isInstanceOf(BadRequestException.class);
	}
}
