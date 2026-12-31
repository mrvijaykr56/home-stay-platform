package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.repository.LeafUnitAvailabilityRepository;
import com.homestay.catalog.dto.PropertyUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.service.PricingService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.AdminPropertyService;
import com.homestay.catalog.service.PropertySearchService;

class CatalogEdgeCasesTest {

	@Test
	void propertySearchServiceRejectsInvalidFilters() {
		PropertySearchService svc = new PropertySearchService(
				mock(PropertyRepository.class), mock(UnitRepository.class),
				mock(PropertyMediaRepository.class), mock(MealPlanRepository.class),
				mock(PricingOverrideRepository.class), mock(LeafUnitAvailabilityRepository.class),
				mock(PricingService.class));

		assertThatThrownBy(() -> svc.search(null, null, null, 0, 0, null, null, null, null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 1, -1, null, null, null, null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 1, 0, null, null, -1, null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 1, 0, null, null, null,
				new BigDecimal("-1"), null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 1, 0, null, null, null,
				null, new BigDecimal("-1"), Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, LocalDate.of(2027, 4, 10), null, 1, 0, null, null, null,
				null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, LocalDate.of(2027, 4, 12), LocalDate.of(2027, 4, 10), 1, 0,
				null, null, null, null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void adminPropertyServiceRejectsInvalidOwnersAndGstins() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		AdminPropertyService svc = new AdminPropertyService(
				propRepo, userRepo, mock(PropertyCaretakerRepository.class), mock(AdminAuditLogger.class));

		UUID ownerId = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		PropertyUpsertRequest req = new PropertyUpsertRequest(
				ownerId, "V", "v", "Nainital", "UK", "Addr",
				null, null, true, "", BigDecimal.TEN, BigDecimal.ZERO, List.of(), Map.of());

		when(userRepo.findById(ownerId)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.create(req, actor)).isInstanceOf(ResourceNotFoundException.class);

		UserEntity inactive = new UserEntity();
		inactive.setActive(false);
		inactive.setRole(UserRole.OWNER);
		when(userRepo.findById(ownerId)).thenReturn(Optional.of(inactive));
		assertThatThrownBy(() -> svc.create(req, actor)).isInstanceOf(BadRequestException.class);

		UserEntity guest = new UserEntity();
		guest.setActive(true);
		guest.setRole(UserRole.GUEST);
		when(userRepo.findById(ownerId)).thenReturn(Optional.of(guest));
		assertThatThrownBy(() -> svc.create(req, actor)).isInstanceOf(BadRequestException.class);

		UserEntity owner = new UserEntity();
		owner.setActive(true);
		owner.setRole(UserRole.OWNER);
		when(userRepo.findById(ownerId)).thenReturn(Optional.of(owner));
		when(propRepo.existsBySlug("v")).thenReturn(false);
		assertThatThrownBy(() -> svc.create(req, actor)).isInstanceOf(BadRequestException.class);

		PropertyUpsertRequest badGstin = new PropertyUpsertRequest(
				ownerId, "V", "v", "Nainital", "UK", "Addr",
				null, null, false, "BADGSTIN", BigDecimal.TEN, BigDecimal.ZERO, List.of(), Map.of());
		assertThatThrownBy(() -> svc.create(badGstin, actor)).isInstanceOf(BadRequestException.class);
	}

	@Test
	void searchMatchesAmenityVariantsLikeFiberWifiAndMangoOrchardLawn() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		PropertySearchService svc = new PropertySearchService(
				propRepo,
				unitRepo,
				mediaRepo,
				mock(MealPlanRepository.class),
				mock(PricingOverrideRepository.class),
				mock(LeafUnitAvailabilityRepository.class),
				mock(PricingService.class));

		UUID propId = UUID.randomUUID();
		PropertyEntity villa = new PropertyEntity();
		villa.setId(propId);
		villa.setName("Nanda Skyglass Chalet");
		villa.setSlug("nanda-skyglass-mukteshwar");
		villa.setCity("Mukteshwar");
		villa.setState("Uttarakhand");
		villa.setAddress("Sitla Ridge");
		villa.setPublished(true);
		villa.setSecurityDepositDefault(new BigDecimal("14000"));
		villa.setAmenities(List.of(
				"Heated Pool",
				"Pet Friendly Villa",
				"Mango Orchard Lawn",
				"High-Speed Fiber Wi-Fi"));

		UnitEntity room = new UnitEntity();
		room.setId(UUID.randomUUID());
		room.setPropertyId(propId);
		room.setUnitType(UnitType.ROOM);
		room.setName("Ridge Suite");
		room.setBaseGuests(2);
		room.setMaxGuests(3);
		room.setWeekdayPrice(new BigDecimal("9000"));
		room.setWeekendPrice(new BigDecimal("11000"));
		room.setActive(true);

		when(propRepo.findByPublishedTrue(Pageable.unpaged())).thenReturn(new PageImpl<>(List.of(villa)));
		when(unitRepo.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(List.of(propId)))
				.thenReturn(List.of(room));
		when(mediaRepo.findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(List.of(propId)))
				.thenReturn(List.of());

		var res = svc.search("Mukteshwar", null, null, 2, 0, 0,
				true, true, true, true, 1, null, null, Pageable.unpaged());
		assertThat(res.getTotalElements()).isEqualTo(1);
	}
}
