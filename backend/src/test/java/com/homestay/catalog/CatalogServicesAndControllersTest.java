package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.catalog.dto.ActiveToggleRequest;
import com.homestay.catalog.dto.CouponUpsertRequest;
import com.homestay.catalog.dto.MealPlanUpsertRequest;
import com.homestay.catalog.dto.PropertyMediaUpdateRequest;
import com.homestay.catalog.dto.PropertyPublishRequest;
import com.homestay.catalog.dto.PropertyUpsertRequest;
import com.homestay.catalog.dto.UnitUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.common.storage.StorageResult;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.mock.web.MockMultipartFile;
import com.homestay.catalog.controller.AdminCouponController;
import com.homestay.catalog.controller.AdminMealPlanController;
import com.homestay.catalog.controller.AdminMediaController;
import com.homestay.catalog.controller.AdminPropertyController;
import com.homestay.catalog.controller.AdminUnitController;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.AdminCouponService;
import com.homestay.catalog.service.AdminMealPlanService;
import com.homestay.catalog.service.AdminMediaService;
import com.homestay.catalog.service.AdminPropertyService;
import com.homestay.catalog.service.AdminUnitService;

class CatalogServicesAndControllersTest {

	private static final UUID ACTOR = UUID.randomUUID();
	private static final AuthenticatedUser PRINCIPAL =
			new AuthenticatedUser(ACTOR, UserRole.ADMIN, "+919999999999", "admin@test.in");

	@Test
	void adminPropertyServiceAndControllerCoverCrudPublishAndValidation() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		PropertyCaretakerRepository caretakerRepo = mock(PropertyCaretakerRepository.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);
		AdminPropertyService svc = new AdminPropertyService(propRepo, userRepo, caretakerRepo, audit);
		AdminPropertyController ctrl = new AdminPropertyController(svc);

		UUID ownerId = UUID.randomUUID();
		UserEntity owner = new UserEntity();
		owner.setRole(UserRole.OWNER);
		owner.setActive(true);
		when(userRepo.findById(ownerId)).thenReturn(Optional.of(owner));

		PropertyUpsertRequest req = new PropertyUpsertRequest(
				ownerId, "Villa Sol", "villa-sol", "Nainital", "Uttarakhand", "Ridge Rd",
				BigDecimal.valueOf(29.38), BigDecimal.valueOf(79.46),
				true, "05AABCD1234F1Z5", new BigDecimal("18.00"), new BigDecimal("10000.00"),
				List.of("Private Pool"), Map.of("checkIn", "14:00"));

		when(propRepo.existsBySlug("villa-sol")).thenReturn(false);
		when(propRepo.save(any(PropertyEntity.class))).thenAnswer(inv -> {
			PropertyEntity e = inv.getArgument(0);
			return e;
		});
		assertThat(ctrl.create(req, PRINCIPAL).getBody().slug()).isEqualTo("villa-sol");

		when(propRepo.findAll(any(Pageable.class))).thenReturn(new PageImpl<>(List.of(new PropertyEntity())));
		assertThat(ctrl.list(Pageable.unpaged()).getBody().getTotalElements()).isEqualTo(1);

		UUID propId = UUID.randomUUID();
		PropertyEntity existing = new PropertyEntity();
		existing.setOwnerId(ownerId);
		existing.setSlug("villa-sol");
		when(propRepo.findById(propId)).thenReturn(Optional.of(existing));
		assertThat(ctrl.get(propId).getBody().slug()).isEqualTo("villa-sol");
		when(propRepo.existsBySlugAndIdNot("villa-sol", propId)).thenReturn(false);
		assertThat(ctrl.update(propId, req, PRINCIPAL).getBody().name()).isEqualTo("Villa Sol");
		assertThat(ctrl.publish(propId, new PropertyPublishRequest(true), PRINCIPAL).getBody().published()).isTrue();

		UUID caretakerId = UUID.randomUUID();
		UserEntity ct = new UserEntity();
		ct.setRole(UserRole.CARETAKER);
		ct.setActive(true);
		when(userRepo.findById(caretakerId)).thenReturn(Optional.of(ct));
		when(caretakerRepo.existsById(any())).thenReturn(false);
		assertThat(ctrl.assignCaretaker(propId, caretakerId, PRINCIPAL).getStatusCode().value()).isEqualTo(204);
		assertThat(ctrl.unassignCaretaker(propId, caretakerId, PRINCIPAL).getStatusCode().value()).isEqualTo(204);

		// Invalid slug duplicate
		when(propRepo.existsBySlug("villa-sol")).thenReturn(true);
		assertThatThrownBy(() -> svc.create(req, ACTOR)).isInstanceOf(ConflictException.class);
	}

	@Test
	void adminUnitMealPlanCouponAndMediaServicesAndControllersWork() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		ObjectStorageAdapter storage = mock(ObjectStorageAdapter.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);

		UUID propId = UUID.randomUUID();
		when(propRepo.existsById(propId)).thenReturn(true);

		// Units
		AdminUnitService unitSvc = new AdminUnitService(unitRepo, propRepo, audit);
		AdminUnitController unitCtrl = new AdminUnitController(unitSvc);
		UnitUpsertRequest villaReq = new UnitUpsertRequest(
				null, "Entire Villa", UnitType.ENTIRE_VILLA, 4, 8,
				new BigDecimal("12000"), new BigDecimal("15000"), new BigDecimal("1500"));
		when(unitRepo.save(any(UnitEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		assertThat(unitCtrl.create(propId, villaReq, PRINCIPAL).getBody().name()).isEqualTo("Entire Villa");
		when(unitRepo.findByPropertyIdOrderByUnitTypeAscNameAsc(propId)).thenReturn(List.of());
		assertThat(unitCtrl.listByProperty(propId).getBody()).isEmpty();

		UnitEntity existingUnit = new UnitEntity();
		existingUnit.setPropertyId(propId);
		existingUnit.setUnitType(UnitType.ENTIRE_VILLA);
		UUID unitId = UUID.randomUUID();
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(existingUnit));
		assertThat(unitCtrl.update(unitId, villaReq, PRINCIPAL).getBody().maxGuests()).isEqualTo(8);
		assertThat(unitCtrl.toggleActive(unitId, new ActiveToggleRequest(false), PRINCIPAL).getBody().active()).isFalse();

		UnitUpsertRequest badRoom = new UnitUpsertRequest(
				null, "Orphan Room", UnitType.ROOM, 2, 3,
				new BigDecimal("5000"), new BigDecimal("6000"), new BigDecimal("1000"));
		assertThatThrownBy(() -> unitSvc.create(propId, badRoom, ACTOR)).isInstanceOf(BadRequestException.class);

		// Meal Plans
		AdminMealPlanService mealSvc = new AdminMealPlanService(mealRepo, propRepo, audit);
		AdminMealPlanController mealCtrl = new AdminMealPlanController(mealSvc);
		MealPlanUpsertRequest mealReq = new MealPlanUpsertRequest(
				"MAP", new BigDecimal("1000"), new BigDecimal("1300"), new BigDecimal("600"));
		when(mealRepo.save(any(MealPlanEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		assertThat(mealCtrl.create(propId, mealReq, PRINCIPAL).getBody().name()).isEqualTo("MAP");
		when(mealRepo.findByPropertyIdOrderByNameAsc(propId)).thenReturn(List.of());
		assertThat(mealCtrl.listByProperty(propId).getBody()).isEmpty();
		UUID mealId = UUID.randomUUID();
		when(mealRepo.findById(mealId)).thenReturn(Optional.of(new MealPlanEntity()));
		assertThat(mealCtrl.update(mealId, mealReq, PRINCIPAL).getBody().name()).isEqualTo("MAP");
		assertThat(mealCtrl.toggleActive(mealId, new ActiveToggleRequest(false), PRINCIPAL).getBody().active()).isFalse();

		// Coupons
		AdminCouponService couponSvc = new AdminCouponService(couponRepo, audit);
		AdminCouponController couponCtrl = new AdminCouponController(couponSvc);
		Instant now = Instant.now();
		CouponUpsertRequest couponReq = new CouponUpsertRequest(
				"SAVE10", DiscountType.PERCENTAGE, new BigDecimal("10.00"),
				new BigDecimal("5000.00"), new BigDecimal("10000.00"),
				now, now.plus(30, ChronoUnit.DAYS), 100);
		when(couponRepo.existsByCodeIgnoreCase("SAVE10")).thenReturn(false);
		when(couponRepo.save(any(CouponEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		assertThat(couponCtrl.create(couponReq, PRINCIPAL).getBody().code()).isEqualTo("SAVE10");
		when(couponRepo.findAll()).thenReturn(List.of());
		assertThat(couponCtrl.listAll().getBody()).isEmpty();
		UUID couponId = UUID.randomUUID();
		when(couponRepo.findById(couponId)).thenReturn(Optional.of(new CouponEntity()));
		when(couponRepo.existsByCodeIgnoreCaseAndIdNot("SAVE10", couponId)).thenReturn(false);
		assertThat(couponCtrl.update(couponId, couponReq, PRINCIPAL).getBody().code()).isEqualTo("SAVE10");
		assertThat(couponCtrl.toggleActive(couponId, new ActiveToggleRequest(false), PRINCIPAL).getBody().active()).isFalse();

		// Media
		AdminMediaService mediaSvc = new AdminMediaService(mediaRepo, propRepo, storage, audit);
		AdminMediaController mediaCtrl = new AdminMediaController(mediaSvc);
		byte[] jpeg = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00, 0x01};
		MockMultipartFile file = new MockMultipartFile("file", "hero.jpg", "image/jpeg", jpeg);
		when(storage.uploadPublicMedia(any(), any(), any()))
				.thenReturn(new StorageResult("properties/p1/hero.jpg", "http://localhost:8080/media/hero.jpg"));
		when(mediaRepo.save(any(PropertyMediaEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		when(mediaRepo.saveAndFlush(any(PropertyMediaEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		when(mediaRepo.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(propId)).thenReturn(List.of());
		assertThat(mediaCtrl.upload(propId, file, "Hero", 0, true, PropertyMediaType.IMAGE, PRINCIPAL).getBody().hero()).isTrue();
		assertThat(mediaCtrl.listByProperty(propId).getBody()).isEmpty();
		UUID mediaId = UUID.randomUUID();
		PropertyMediaEntity mediaEntity = new PropertyMediaEntity();
		mediaEntity.setPropertyId(propId);
		mediaEntity.setR2Key("properties/p1/hero.jpg");
		when(mediaRepo.findById(mediaId)).thenReturn(Optional.of(mediaEntity));
		assertThat(mediaCtrl.updateMetadata(
				mediaId, new PropertyMediaUpdateRequest("Updated", 1, false, PropertyMediaType.PANORAMA_360), PRINCIPAL)
				.getBody().mediaType()).isEqualTo(PropertyMediaType.PANORAMA_360);
		assertThat(mediaCtrl.delete(mediaId, PRINCIPAL).getStatusCode().value()).isEqualTo(204);

		// Missing property guard
		UUID missing = UUID.randomUUID();
		when(propRepo.existsById(missing)).thenReturn(false);
		assertThatThrownBy(() -> mediaSvc.listByProperty(missing)).isInstanceOf(ResourceNotFoundException.class);
	}
}
