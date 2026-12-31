package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.booking.controller.DevPaymentSimulationController;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.DevUttarakhandSeedRunner;
import com.homestay.catalog.service.PropertySearchService;
import com.homestay.common.auth.DevOtpDeliveryAdapter;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.DevPrivateStorageController;
import com.homestay.common.storage.DevSignedStorageAdapter;
import com.homestay.common.storage.LocalStubStorageAdapter;
import com.homestay.common.storage.StorageConfiguration;
import com.homestay.ops.entity.GuestKycEntity;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.service.GuestKycService;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.service.PricingService;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import tools.jackson.databind.ObjectMapper;

class DevVerticalSliceSupportTest {

	@TempDir
	Path tempDir;

	@Test
	void devOtpSignedStorageAndStorageConfigCoverAllBranches() {
		new DevOtpDeliveryAdapter().sendOtp("+919876543210", "123456", 300);

		StorageProperties storageProps = new StorageProperties();
		storageProps.setLocalRootDir(tempDir.toString());
		storageProps.setPublicMediaCdnBaseUrl("http://localhost:8080/media");

		AuthProperties authProps = new AuthProperties();
		authProps.setJwtSecret("dev-signing-secret-must-be-at-least-32-chars");

		StorageConfiguration cfg = new StorageConfiguration();
		assertThat(cfg.objectStorageAdapter(storageProps, authProps, new MockEnvironment().withProperty("dummy", "1")))
				.isExactlyInstanceOf(LocalStubStorageAdapter.class);
		assertThat(cfg.objectStorageAdapter(storageProps, authProps, new MockEnvironment() {
			{
				setActiveProfiles("dev");
			}
		})).isInstanceOf(DevSignedStorageAdapter.class);

		DevSignedStorageAdapter adapter = new DevSignedStorageAdapter(storageProps, authProps.getJwtSecret());
		byte[] pngBytes = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
		String key = adapter.uploadPrivateKyc("kyc/b1/test.png", pngBytes, "image/png");
		String signedUrl = adapter.generatePrivateKycPresignedUrl(key, Duration.ofMinutes(5));
		assertThat(signedUrl).startsWith("/api/v1/dev/storage/private?");

		String[] qs = signedUrl.substring(signedUrl.indexOf('?') + 1).split("&");
		long expires = Long.parseLong(qs[1].split("=")[1]);
		String sig = qs[3].split("=")[1];

		DevPrivateStorageController ctrl = new DevPrivateStorageController(adapter);
		var res = ctrl.downloadPrivate(key, expires, sig);
		assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(res.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);
		assertThat(res.getBody()).isEqualTo(pngBytes);

		assertThatThrownBy(() -> ctrl.downloadPrivate(key, expires, "bad-sig"))
				.isInstanceOf(UnauthorizedException.class);
		assertThatThrownBy(() -> ctrl.downloadPrivate(key, 1L, sig))
				.isInstanceOf(UnauthorizedException.class);
		assertThatThrownBy(() -> adapter.generatePrivateKycPresignedUrl("../bad", Duration.ofMinutes(1)))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> adapter.generatePrivateKycPresignedUrl(key, Duration.ofMinutes(10)))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void devPaymentSimulationValidatesAuthIdorStubAndDispatchesWebhook() {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		BookingConfirmationService confirmSvc = mock(BookingConfirmationService.class);
		RazorpayProperties rzpProps = new RazorpayProperties();
		rzpProps.setWebhookSecret("dev-webhook-secret-123456");
		rzpProps.setAllowStub(true);

		DevPaymentSimulationController ctrl = new DevPaymentSimulationController(
				bookingRepo, confirmSvc, rzpProps, new ObjectMapper());

		UUID guestId = UUID.randomUUID();
		AuthenticatedUser guest = new AuthenticatedUser(guestId, UserRole.GUEST, "+919876543210", null);
		AuthenticatedUser otherGuest = new AuthenticatedUser(UUID.randomUUID(), UserRole.GUEST, "+919811111111", null);

		BookingEntity pending = new BookingEntity();
		pending.setBookingCode("HS-DEV1");
		pending.setGuestId(guestId);
		pending.setStatus(BookingStatus.PENDING);
		pending.setTotalPayable(new BigDecimal("16200.00"));
		pending.setRazorpayOrderId("order_stub_1");
		when(bookingRepo.findByBookingCode("HS-DEV1")).thenReturn(Optional.of(pending));

		assertThatThrownBy(() -> ctrl.simulateSuccess(
				new DevPaymentSimulationController.SimulatePaymentRequest("HS-DEV1"), otherGuest))
				.isInstanceOf(ForbiddenException.class);

		var okRes = ctrl.simulateSuccess(
				new DevPaymentSimulationController.SimulatePaymentRequest("hs-dev1"), guest);
		assertThat(okRes.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(okRes.getBody().status()).isEqualTo(BookingStatus.CONFIRMED);
		verify(confirmSvc).processRazorpayWebhook(any(String.class), any(String.class));

		pending.setStatus(BookingStatus.CONFIRMED);
		pending.setRazorpayPaymentId("pay_existing");
		assertThat(ctrl.simulateSuccess(
				new DevPaymentSimulationController.SimulatePaymentRequest("HS-DEV1"), guest)
				.getBody().paymentId()).isEqualTo("pay_existing");

		rzpProps.setAllowStub(false);
		assertThatThrownBy(() -> ctrl.simulateSuccess(
				new DevPaymentSimulationController.SimulatePaymentRequest("HS-DEV1"), guest))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void devSeederIsIdempotentAcrossEmptyAndPreSeededStates() throws Exception {
		UserRepository userRepo = mock(UserRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		TaxRuleRepository taxRepo = mock(TaxRuleRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		StorageProperties sp = new StorageProperties();
		sp.setLocalRootDir(tempDir.toString());
		sp.setPublicMediaCdnBaseUrl("http://localhost:8080/media");
		LocalStubStorageAdapter storage = new LocalStubStorageAdapter(sp);

		Path packDir = tempDir.resolve("seed-packs").resolve("nanda-skyglass-mukteshwar");
		java.nio.file.Files.createDirectories(packDir);
		java.nio.file.Files.write(packDir.resolve("tour.mp4"), "0000ftypisom".getBytes());
		java.nio.file.Files.write(packDir.resolve("panorama-360.jpg"), new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0});

		PropertyEntity draftProp = new PropertyEntity();
		draftProp.setId(UUID.randomUUID());
		draftProp.setSlug("draft-estate");
		draftProp.setPublished(false);

		PropertyEntity needsRichMedia = new PropertyEntity();
		needsRichMedia.setId(UUID.randomUUID());
		needsRichMedia.setSlug("custom-villa-fallback");
		needsRichMedia.setName("Custom Villa");
		needsRichMedia.setPublished(true);

		PropertyEntity alreadyComplete = new PropertyEntity();
		alreadyComplete.setId(UUID.randomUUID());
		alreadyComplete.setSlug("nanda-skyglass-mukteshwar");
		alreadyComplete.setPublished(true);

		PropertyMediaEntity existingVideo = new PropertyMediaEntity();
		existingVideo.setMediaType(PropertyMediaType.VIDEO);
		PropertyMediaEntity existingPano = new PropertyMediaEntity();
		existingPano.setMediaType(PropertyMediaType.PANORAMA_360);

		when(propRepo.findAll()).thenReturn(List.of(draftProp, needsRichMedia, alreadyComplete));
		when(mediaRepo.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(any())).thenReturn(List.of());
		when(mediaRepo.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(alreadyComplete.getId()))
				.thenReturn(List.of(existingVideo, existingPano));

		when(taxRepo.findAllByOrderByEffectiveFromDescMinNightlyTariffAsc()).thenReturn(List.of());
		when(couponRepo.findByCodeIgnoreCase(any())).thenReturn(Optional.empty());
		when(propRepo.findBySlug(any())).thenReturn(Optional.empty());
		when(userRepo.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
		when(userRepo.findByPhone(any())).thenReturn(Optional.empty());
		when(userRepo.save(any())).thenAnswer(inv -> {
			UserEntity u = inv.getArgument(0);
			u.setId(UUID.randomUUID());
			return u;
		});
		when(propRepo.save(any())).thenAnswer(inv -> {
			PropertyEntity p = inv.getArgument(0);
			if (p.getId() == null) p.setId(UUID.randomUUID());
			return p;
		});
		when(unitRepo.save(any())).thenAnswer(inv -> {
			UnitEntity u = inv.getArgument(0);
			if (u.getId() == null) u.setId(UUID.randomUUID());
			return u;
		});
		when(unitRepo.findByPropertyIdOrderByUnitTypeAscNameAsc(any())).thenReturn(List.of());
		when(mealRepo.findByPropertyIdOrderByNameAsc(any())).thenReturn(List.of());
		when(overrideRepo.findByUnitId(any())).thenReturn(List.of());

		DevUttarakhandSeedRunner runner = new DevUttarakhandSeedRunner(
				userRepo, propRepo, unitRepo, mediaRepo, mealRepo, overrideRepo, taxRepo, couponRepo,
				storage, sp, new BCryptPasswordEncoder());
		runner.run(null);

		verify(taxRepo, org.mockito.Mockito.times(2)).save(any());
		verify(couponRepo, org.mockito.Mockito.times(4)).save(any(CouponEntity.class));
		verify(propRepo, org.mockito.Mockito.times(5)).save(any(PropertyEntity.class));
		verify(mediaRepo, org.mockito.Mockito.times(27)).save(any(PropertyMediaEntity.class));
		verify(mealRepo, org.mockito.Mockito.times(10)).save(any(MealPlanEntity.class));
		verify(overrideRepo, org.mockito.Mockito.times(5)).save(any(PricingOverrideEntity.class));
	}

	@Test
	void propertySearchTagSortingAndGuestKycListWorkCleanly() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		PricingService pricingSvc = mock(PricingService.class);

		UUID p1Id = UUID.randomUUID();
		PropertyEntity p1 = new PropertyEntity();
		p1.setId(p1Id);
		p1.setName("Nanda Glass");
		p1.setSlug("nanda-glass");
		p1.setCity("Mukteshwar");
		p1.setState("Uttarakhand");
		p1.setAddress("Sitla");
		p1.setAmenities(List.of("Nanda Devi Snow View", "Chef on Call", "Deodar Forest"));
		p1.setPolicies(Map.of("heatingType", "Oak Hearth"));
		p1.setPublished(true);

		UnitEntity uVilla = new UnitEntity();
		uVilla.setId(UUID.randomUUID());
		uVilla.setPropertyId(p1Id);
		uVilla.setUnitType(UnitType.ENTIRE_VILLA);
		uVilla.setBaseGuests(4);
		uVilla.setMaxGuests(8);
		uVilla.setWeekdayPrice(new BigDecimal("20000.00"));
		uVilla.setWeekendPrice(new BigDecimal("24000.00"));

		PropertyMediaEntity m1 = new PropertyMediaEntity();
		m1.setPropertyId(p1Id);
		m1.setMediaType(PropertyMediaType.IMAGE);
		m1.setCdnUrl("http://localhost:8080/media/1.jpg");
		PropertyMediaEntity mVid = new PropertyMediaEntity();
		mVid.setPropertyId(p1Id);
		mVid.setMediaType(PropertyMediaType.VIDEO);
		mVid.setCdnUrl("http://localhost:8080/media/tour.mp4");
		PropertyMediaEntity mPano = new PropertyMediaEntity();
		mPano.setPropertyId(p1Id);
		mPano.setMediaType(PropertyMediaType.PANORAMA_360);
		mPano.setCdnUrl("http://localhost:8080/media/pano.jpg");

		when(propRepo.findByPublishedTrue(Pageable.unpaged())).thenReturn(new PageImpl<>(List.of(p1)));
		when(unitRepo.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(eq(List.of(p1Id))))
				.thenReturn(List.of(uVilla));
		when(mediaRepo.findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(eq(List.of(p1Id))))
				.thenReturn(List.of(m1, mVid, mPano));

		PropertySearchService svc = new PropertySearchService(
				propRepo, unitRepo, mediaRepo, mealRepo, overrideRepo, null, pricingSvc);
		for (String tag : List.of("snow", "fireplace", "forest", "chef", "groups", "entireVilla")) {
			var res = svc.search(null, null, null, 2, 0, 0, null, null, null, null, tag, "priceAsc",
					null, null, null, Pageable.unpaged());
			assertThat(res.getContent()).hasSize(1);
			assertThat(res.getContent().get(0).previewMediaUrls()).containsExactly("http://localhost:8080/media/1.jpg");
			assertThat(res.getContent().get(0).videoUrl()).isEqualTo("http://localhost:8080/media/tour.mp4");
			assertThat(res.getContent().get(0).hasPanorama360()).isTrue();
		}
		when(mediaRepo.findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(eq(List.of(p1Id))))
				.thenReturn(List.of(mPano));
		var panoOnlyRes = svc.search(null, null, null, 2, 0, 0, null, null, null, null, null, "priceAsc",
				null, null, null, Pageable.unpaged());
		assertThat(panoOnlyRes.getContent().get(0).heroImageUrl()).isEqualTo("http://localhost:8080/media/pano.jpg");
		assertThat(panoOnlyRes.getContent().get(0).previewMediaUrls()).containsExactly("http://localhost:8080/media/pano.jpg");
		assertThat(svc.search(null, null, null, 2, 0, 0, null, null, null, null, "riverside", "capacity",
				null, null, null, Pageable.unpaged()).getContent()).isEmpty();

		BookingRepository bookingRepo = mock(BookingRepository.class);
		GuestKycRepository kycRepo = mock(GuestKycRepository.class);
		GuestKycService kycSvc = new GuestKycService(bookingRepo, kycRepo, null);
		UUID guestId = UUID.randomUUID();
		BookingEntity booking = new BookingEntity();
		booking.setId(UUID.randomUUID());
		booking.setBookingCode("HS-KYC1");
		booking.setGuestId(guestId);
		GuestKycEntity kyc = new GuestKycEntity();
		kyc.setBookingId(booking.getId());
		kyc.setGuestName("Rohan");
		kyc.setIdType(GuestIdType.AADHAAR);
		when(bookingRepo.findByBookingCode("HS-KYC1")).thenReturn(Optional.of(booking));
		when(kycRepo.findByBookingIdOrderByCreatedAtDesc(booking.getId())).thenReturn(List.of(kyc));

		AuthenticatedUser actor = new AuthenticatedUser(guestId, UserRole.GUEST, "+919876543210", null);
		assertThat(kycSvc.listKyc("HS-KYC1", actor)).hasSize(1);
		assertThatThrownBy(() -> kycSvc.listKyc("HS-KYC1",
				new AuthenticatedUser(UUID.randomUUID(), UserRole.GUEST, "+919000000000", null)))
				.isInstanceOf(ForbiddenException.class);
	}
}
