package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.booking.controller.BookingController;
import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.repository.LeafUnitAvailabilityRepository;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.service.BookingStatusEventBus;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.booking.service.PaymentGatewayAdapter;
import com.homestay.booking.service.RedisLeafUnitLockService;
import com.homestay.catalog.controller.PublicPropertyController;
import com.homestay.catalog.controller.SharedShortlistController;
import com.homestay.catalog.dto.CreateReviewRequest;
import com.homestay.catalog.dto.PropertyAvailabilityCalendarResponse;
import com.homestay.catalog.dto.PropertyReviewResponse;
import com.homestay.catalog.dto.PropertyReviewsPageResponse;
import com.homestay.catalog.dto.PublicPropertyResponse;
import com.homestay.catalog.dto.ShortlistCreateRequest;
import com.homestay.catalog.dto.ShortlistResponse;
import com.homestay.catalog.dto.ShortlistVoteRequest;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.entity.PropertyReviewEntity;
import com.homestay.catalog.entity.SharedShortlistEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.PropertyReviewRepository;
import com.homestay.catalog.repository.SharedShortlistRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.DevUttarakhandSeedRunner;
import com.homestay.catalog.service.PropertyAvailabilityCalendarService;
import com.homestay.catalog.service.PropertyReviewService;
import com.homestay.catalog.service.PropertySearchService;
import com.homestay.catalog.service.SharedShortlistService;
import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.LocalStubStorageAdapter;
import com.homestay.common.telemetry.TelemetryController;
import com.homestay.common.telemetry.TelemetryEventRequest;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.pricing.dto.NightlyRateBreakdown;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.service.PricingService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

class GuestFaangServicesUnitTest {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

	@org.junit.jupiter.api.io.TempDir
	java.nio.file.Path tempDir;

	@Test
	void availabilityCalendarResolvesLeafBlocksActiveHoldsAndOverrides() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		LeafUnitResolver resolver = new LeafUnitResolver(unitRepo);
		AvailabilityBlockRepository blockRepo = mock(AvailabilityBlockRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		PricingService pricingSvc = mock(PricingService.class);

		PropertyAvailabilityCalendarService svc = new PropertyAvailabilityCalendarService(
				propRepo, unitRepo, resolver, blockRepo, bookingRepo, overrideRepo, pricingSvc);
		PublicPropertyController ctrl = new PublicPropertyController(mock(PropertySearchService.class), svc, null);

		UUID propId = UUID.randomUUID();
		PropertyEntity prop = new PropertyEntity();
		prop.setId(propId);
		prop.setSlug("cedar-crest-almora");
		prop.setPublished(true);

		UnitEntity villa = new UnitEntity();
		villa.setId(UUID.randomUUID());
		villa.setPropertyId(propId);
		villa.setName("Entire Estate");
		villa.setUnitType(UnitType.ENTIRE_VILLA);
		villa.setWeekdayPrice(new BigDecimal("22000.00"));
		villa.setWeekendPrice(new BigDecimal("26000.00"));

		UnitEntity room1 = new UnitEntity();
		room1.setId(UUID.randomUUID());
		room1.setPropertyId(propId);
		room1.setParentUnitId(villa.getId());
		room1.setName("Room 1");
		room1.setUnitType(UnitType.ROOM);
		room1.setWeekdayPrice(new BigDecimal("8000.00"));

		LocalDate today = LocalDate.now(IST);
		LocalDate blockDay = today.plusDays(2);
		LocalDate holdDay = today.plusDays(4);

		AvailabilityBlockEntity block = new AvailabilityBlockEntity();
		block.setUnitId(room1.getId());
		block.setStayDates(new LocalDateRange(blockDay, blockDay.plusDays(1)));
		block.setBlockType(BlockType.BOOKING);

		BookingEntity hold = new BookingEntity();
		hold.setUnitId(villa.getId());
		hold.setCheckIn(holdDay);
		hold.setCheckOut(holdDay.plusDays(1));

		PricingOverrideEntity override = new PricingOverrideEntity();
		override.setUnitId(villa.getId());
		override.setOverrideDates(new LocalDateRange(today.plusDays(1), today.plusDays(3)));
		override.setNightlyPrice(new BigDecimal("29500.00"));
		override.setMinNights(2);
		override.setLabel("Winter Fest");

		when(propRepo.findBySlugAndPublishedTrue("cedar-crest-almora")).thenReturn(Optional.of(prop));
		when(unitRepo.findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(propId))
				.thenReturn(List.of(villa, room1));
		when(unitRepo.findByParentUnitIdAndActiveTrueOrderByIdAsc(villa.getId()))
				.thenReturn(List.of(room1));
		when(blockRepo.findOverlappingBlocks(eq(List.of(room1.getId())), any(), any()))
				.thenReturn(List.of(block));
		when(bookingRepo.findActiveHoldsOverlappingRange(any(), any(), any()))
				.thenReturn(List.of(hold));
		when(overrideRepo.findOverlappingOverrides(eq(villa.getId()), any(), any()))
				.thenReturn(List.of(override));
		when(pricingSvc.previewNightlyRate(any(UnitEntity.class), any(), any())).thenAnswer(inv -> {
			LocalDate d = inv.getArgument(2);
			return !d.isBefore(today.plusDays(1)) && d.isBefore(today.plusDays(3))
					? new NightlyRateBreakdown(d, new BigDecimal("29500.00"), "OVERRIDE:Winter Fest")
					: new NightlyRateBreakdown(d, new BigDecimal("22000.00"), "WEEKDAY");
		});

		PropertyAvailabilityCalendarResponse res = ctrl.getAvailabilityCalendar(
				"cedar-crest-almora", null, today.minusDays(5), 6).getBody();
		assertThat(res).isNotNull();
		assertThat(res.unitId()).isEqualTo(villa.getId());
		assertThat(res.days()).hasSize(6);
		assertThat(res.days().get(1).minNights()).isEqualTo(2);
		assertThat(res.days().get(1).nightlyPrice()).isEqualByComparingTo("29500.00");
		assertThat(res.days().get(2).available()).isFalse();
		assertThat(res.days().get(4).available()).isFalse();
		assertThat(res.days().get(5).available()).isTrue();

		// Specific room selection & edge errors
		assertThat(svc.getCalendar("cedar-crest-almora", room1.getId(), today, 3).unitId()).isEqualTo(room1.getId());
		assertThatThrownBy(() -> svc.getCalendar("cedar-crest-almora", null, today, 0))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.getCalendar("cedar-crest-almora", null, today, 94))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.getCalendar("cedar-crest-almora", UUID.randomUUID(), today, 5))
				.isInstanceOf(ResourceNotFoundException.class);

		when(unitRepo.findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(propId)).thenReturn(List.of());
		assertThatThrownBy(() -> svc.getCalendar("cedar-crest-almora", null, null, null))
				.isInstanceOf(ResourceNotFoundException.class);

		when(unitRepo.findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(propId)).thenReturn(List.of(room1));
		assertThat(svc.getCalendar("cedar-crest-almora", null, null, null).unitId()).isEqualTo(room1.getId());
	}

	@Test
	void propertyReviewsServiceAndControllerEnforceCompletionGatingAndSummaries() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		PropertyReviewRepository reviewRepo = mock(PropertyReviewRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		PropertyReviewService svc = new PropertyReviewService(propRepo, reviewRepo, bookingRepo, userRepo);
		PublicPropertyController propCtrl = new PublicPropertyController(mock(PropertySearchService.class), null, svc);

		UUID propId = UUID.randomUUID();
		PropertyEntity prop = new PropertyEntity();
		prop.setId(propId);
		prop.setSlug("nanda-skyglass");
		prop.setPublished(true);
		when(propRepo.findBySlugAndPublishedTrue("nanda-skyglass")).thenReturn(Optional.of(prop));

		when(reviewRepo.findByPropertyIdOrderByCreatedAtDesc(propId)).thenReturn(List.of());
		PropertyReviewsPageResponse empty = propCtrl.getReviews("Nanda-Skyglass").getBody();
		assertThat(empty).isNotNull();
		assertThat(empty.summary().reviewCount()).isZero();
		assertThat(empty.summary().averageRating()).isNull();

		UUID guestId = UUID.randomUUID();
		BookingEntity booking = new BookingEntity();
		booking.setId(UUID.randomUUID());
		booking.setBookingCode("HS-REV1");
		booking.setPropertyId(propId);
		booking.setGuestId(guestId);
		booking.setCheckIn(LocalDate.of(2027, 3, 10));
		booking.setStatus(BookingStatus.CONFIRMED);
		when(bookingRepo.findByBookingCode("HS-REV1")).thenReturn(Optional.of(booking));

		AuthenticatedUser actor = new AuthenticatedUser(guestId, UserRole.GUEST, "+919800000001", null);
		AuthenticatedUser other = new AuthenticatedUser(UUID.randomUUID(), UserRole.GUEST, "+919800000002", null);
		CreateReviewRequest req = new CreateReviewRequest(5, 5, 5, 4, 5, "Warm hearth and pristine forest rooms.");

		assertThatThrownBy(() -> svc.submitReview("HS-REV1", req, other)).isInstanceOf(ForbiddenException.class);
		assertThatThrownBy(() -> svc.submitReview("HS-REV1", req, actor)).isInstanceOf(BadRequestException.class);

		booking.setStatus(BookingStatus.COMPLETED);
		when(reviewRepo.existsByBookingId(booking.getId())).thenReturn(true);
		assertThatThrownBy(() -> svc.submitReview("HS-REV1", req, actor)).isInstanceOf(ConflictException.class);

		when(reviewRepo.existsByBookingId(booking.getId())).thenReturn(false);
		UserEntity guest = new UserEntity();
		guest.setFullName("Rohan Kapoor");
		when(userRepo.findById(guestId)).thenReturn(Optional.of(guest));
		when(reviewRepo.save(any(PropertyReviewEntity.class))).thenAnswer(inv -> {
			PropertyReviewEntity r = inv.getArgument(0);
			ReflectionTestUtils.invokeMethod(r, "onCreate");
			r.setId(UUID.randomUUID());
			return r;
		});

		PropertyReviewResponse created = svc.submitReview("hs-rev1", req, actor);
		assertThat(created.guestDisplayName()).isEqualTo("Rohan K.");
		assertThat(created.stayMonth()).isEqualTo("March 2027");
		assertThat(created.verifiedStay()).isTrue();
		assertThat(created.id()).isNotNull();

		PropertyReviewEntity e = new PropertyReviewEntity();
		e.setPropertyId(propId);
		e.setBookingId(booking.getId());
		e.setGuestId(guestId);
		e.setGuestDisplayName("Meera");
		e.setOverallRating(4);
		e.setCaretakerScore(5);
		e.setCleanlinessScore(4);
		e.setConnectivityScore(4);
		e.setWarmthScore(5);
		e.setComment("Cozy!");
		e.setStayMonth("February 2027");
		e.setVerifiedStay(true);
		e.setCreatedAt(Instant.now());
		when(reviewRepo.findByPropertyIdOrderByCreatedAtDesc(propId)).thenReturn(List.of(e));
		assertThat(propCtrl.getReviews("nanda-skyglass").getBody().summary().averageRating()).isEqualTo(4.0);
		assertThat(e.getBookingId()).isEqualTo(booking.getId());
		assertThat(e.getGuestId()).isEqualTo(guestId);
		assertThat(e.getPropertyId()).isEqualTo(propId);
		assertThat(e.getComment()).isEqualTo("Cozy!");
	}

	@Test
	void sharedShortlistServiceAndControllerManageCreationAndAtomicVoting() {
		SharedShortlistRepository shortlistRepo = mock(SharedShortlistRepository.class);
		PropertySearchService searchSvc = mock(PropertySearchService.class);
		SharedShortlistService svc = new SharedShortlistService(shortlistRepo, searchSvc);
		SharedShortlistController ctrl = new SharedShortlistController(svc);

		UUID p1 = UUID.randomUUID();
		PropertyEntity pe = new PropertyEntity();
		ReflectionTestUtils.setField(pe, "id", p1);
		pe.setName("Nanda Skyglass");
		pe.setSlug("nanda-skyglass");
		pe.setCity("Mukteshwar");
		pe.setState("Uttarakhand");
		pe.setAddress("Sitla");
		PublicPropertyResponse summary = PublicPropertyResponse.from(
				pe, "/media/hero.jpg", List.of("/media/hero.jpg"), null, false,
				3, 8, new BigDecimal("22000.00"), null, null, 4, 4.9, 2);

		assertThatThrownBy(() -> svc.create(
				new ShortlistCreateRequest("Trip", LocalDate.of(2027, 5, 10), null, 2, 0, List.of(p1)), null))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.create(
				new ShortlistCreateRequest("Trip", LocalDate.of(2027, 5, 10), LocalDate.of(2027, 5, 10), 2, 0, List.of(p1)), null))
				.isInstanceOf(BadRequestException.class);

		when(searchSvc.getPublishedSummariesByIds(any(), any(), any(), eq(4), eq(1))).thenReturn(List.of());
		assertThatThrownBy(() -> svc.create(
				new ShortlistCreateRequest("Trip", null, null, 4, 1, List.of(p1)), null))
				.isInstanceOf(BadRequestException.class);

		when(searchSvc.getPublishedSummariesByIds(any(), any(), any(), eq(4), eq(1))).thenReturn(List.of(summary));
		when(shortlistRepo.findByShareToken(any())).thenReturn(Optional.empty());
		when(shortlistRepo.save(any(SharedShortlistEntity.class))).thenAnswer(inv -> {
			SharedShortlistEntity entity = inv.getArgument(0);
			ReflectionTestUtils.invokeMethod(entity, "onCreate");
			entity.setId(UUID.randomUUID());
			return entity;
		});

		AuthenticatedUser actor = new AuthenticatedUser(UUID.randomUUID(), UserRole.GUEST, "+919800000005", null);
		var createRes = ctrl.create(
				new ShortlistCreateRequest("  ", LocalDate.of(2027, 5, 10), LocalDate.of(2027, 5, 12), 4, 1, List.of(p1)),
				actor);
		assertThat(createRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		ShortlistResponse body = createRes.getBody();
		assertThat(body).isNotNull();
		assertThat(body.title()).isEqualTo("Uttarakhand Group Shortlist");
		assertThat(body.votes()).containsEntry(p1.toString(), 0);

		SharedShortlistEntity persisted = new SharedShortlistEntity();
		persisted.setId(UUID.randomUUID());
		persisted.setShareToken(body.shareToken());
		persisted.setTitle("Kumaon Family Plan");
		persisted.setCheckIn(LocalDate.of(2027, 5, 10));
		persisted.setCheckOut(LocalDate.of(2027, 5, 12));
		persisted.setAdults(4);
		persisted.setChildren(1);
		persisted.setPropertyIds(List.of(p1.toString()));
		persisted.setVotes(Map.of(p1.toString(), 0));
		persisted.setCreatedByUserId(actor.userId());
		persisted.setCreatedAt(Instant.now());

		when(shortlistRepo.findByShareToken(body.shareToken())).thenReturn(Optional.of(persisted));
		when(shortlistRepo.findByShareTokenForUpdate(body.shareToken())).thenReturn(Optional.of(persisted));
		assertThat(ctrl.getByToken(body.shareToken()).getBody().title()).isEqualTo("Kumaon Family Plan");

		var voted = ctrl.vote(body.shareToken(), new ShortlistVoteRequest(p1)).getBody();
		assertThat(voted).isNotNull();
		assertThat(voted.votes()).containsEntry(p1.toString(), 1);

		assertThatThrownBy(() -> svc.vote(body.shareToken(), new ShortlistVoteRequest(UUID.randomUUID())))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.getByToken("   ")).isInstanceOf(ResourceNotFoundException.class);
		assertThat(persisted.getCreatedByUserId()).isEqualTo(actor.userId());
	}

	@Test
	void sseEventBusTelemetryAndBookingControllerStreamAndReviewWorkCleanly() {
		BookingStatusEventBus bus = new BookingStatusEventBus();
		UUID pId = UUID.randomUUID();
		UUID uId = UUID.randomUUID();

		BookingStatusResponse pending = new BookingStatusResponse(
				"HS-SSE1", BookingStatus.PENDING, BookingSource.DIRECT, pId, uId,
				LocalDate.of(2027, 6, 1), LocalDate.of(2027, 6, 3), 2, 0,
				new BigDecimal("18000.00"), new BigDecimal("5000.00"), "order_1", Instant.now().plusSeconds(300), null);
		BookingStatusResponse confirmed = new BookingStatusResponse(
				"HS-SSE1", BookingStatus.CONFIRMED, BookingSource.DIRECT, pId, uId,
				LocalDate.of(2027, 6, 1), LocalDate.of(2027, 6, 3), 2, 0,
				new BigDecimal("18000.00"), new BigDecimal("5000.00"), "order_1", Instant.now().plusSeconds(300), "INV-1");

		assertThat(bus.subscribe("HS-SSE1", pending)).isNotNull();
		bus.publish(pending);
		bus.publish(confirmed);
		assertThat(bus.subscribe("hs-sse1", confirmed)).isNotNull();
		bus.publish(confirmed);

		TelemetryController telEmpty = new TelemetryController();
		assertThat(telEmpty.recordWebVital(new TelemetryEventRequest("LCP", 1120.5, "/villa/nanda?foo=1", null))
				.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);

		SimpleMeterRegistry registry = new SimpleMeterRegistry();
		TelemetryController tel = new TelemetryController(Optional.of(registry));
		tel.recordWebVital(new TelemetryEventRequest("LCP", 1450.0, "/stays/Mukteshwar?checkIn=2027-01-01", "mobile"));
		tel.recordWebVital(new TelemetryEventRequest("FUNNEL_CONFIRMED", 1.0, "/" + "a".repeat(130), "tablet"));
		assertThat(registry.find("homestay.guest.webvitals").summary().count()).isEqualTo(1);
		assertThat(registry.find("homestay.guest.funnel").counter().count()).isEqualTo(1.0);

		BookingHoldService holdSvc = mock(BookingHoldService.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		InvoiceRepository invoiceRepo = mock(InvoiceRepository.class);
		FinanceLedgerService financeSvc = mock(FinanceLedgerService.class);
		PropertyReviewService reviewSvc = mock(PropertyReviewService.class);
		BookingController bookingCtrl = new BookingController(
				holdSvc, bookingRepo, invoiceRepo, financeSvc, null, null, bus, reviewSvc);

		UUID guestId = UUID.randomUUID();
		AuthenticatedUser guest = new AuthenticatedUser(guestId, UserRole.GUEST, "+919800000010", null);
		BookingEntity booking = new BookingEntity();
		booking.setId(UUID.randomUUID());
		booking.setBookingCode("HS-SSE1");
		booking.setGuestId(guestId);
		booking.setPropertyId(pId);
		booking.setUnitId(uId);
		booking.setStatus(BookingStatus.PENDING);
		booking.setSource(BookingSource.DIRECT);
		booking.setCheckIn(LocalDate.of(2027, 6, 1));
		booking.setCheckOut(LocalDate.of(2027, 6, 3));
		booking.setAdults(2);
		booking.setTotalPayable(new BigDecimal("18000.00"));
		booking.setSecurityDeposit(new BigDecimal("5000.00"));
		when(bookingRepo.findByBookingCode("HS-SSE1")).thenReturn(Optional.of(booking));

		assertThat(bookingCtrl.streamEvents("HS-SSE1", guest)).isNotNull();
		CreateReviewRequest revReq = new CreateReviewRequest(5, 5, 5, 5, 5, "Flawless arrival and hearth.");
		PropertyReviewResponse revRes = new PropertyReviewResponse(
				UUID.randomUUID(), "Test G.", 5, 5, 5, 5, 5, revReq.comment(), "June 2027", true, Instant.now());
		when(reviewSvc.submitReview("HS-SSE1", revReq, guest)).thenReturn(revRes);
		assertThat(bookingCtrl.submitReview("HS-SSE1", revReq, guest).getStatusCode()).isEqualTo(HttpStatus.CREATED);
	}

	@Test
	void propertySearchBoundsRatingSortAndShortlistSummariesWorkCleanly() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		LeafUnitAvailabilityRepository availRepo = mock(LeafUnitAvailabilityRepository.class);
		PricingService pricingSvc = mock(PricingService.class);
		PropertyReviewRepository reviewRepo = mock(PropertyReviewRepository.class);

		PropertySearchService svc = new PropertySearchService(
				propRepo, unitRepo, mediaRepo, mealRepo, overrideRepo, availRepo, pricingSvc, reviewRepo);
		PublicPropertyController ctrl = new PublicPropertyController(svc, null, null);

		assertThatThrownBy(() -> svc.search(null, null, null, 2, 0, 0, null, null, null, null,
				null, null, null, null, null, new BigDecimal("31.0"), new BigDecimal("30.0"), null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 2, 0, 0, null, null, null, null,
				null, null, null, null, null, null, null, new BigDecimal("80.0"), new BigDecimal("78.0"), Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.search(null, null, null, 2, 0, 0, null, null, null, null,
				null, null, null, null, null, new BigDecimal("95.0"), null, null, null, Pageable.unpaged()))
				.isInstanceOf(BadRequestException.class);

		UUID p1Id = UUID.randomUUID();
		PropertyEntity p1 = new PropertyEntity();
		p1.setId(p1Id);
		p1.setName("Mukteshwar Estate");
		p1.setSlug("mukteshwar-estate");
		p1.setCity("Mukteshwar");
		p1.setState("Uttarakhand");
		p1.setAddress("Sitla");
		p1.setLatitude(new BigDecimal("29.47"));
		p1.setLongitude(new BigDecimal("79.64"));
		p1.setPublished(true);

		UUID p2Id = UUID.randomUUID();
		PropertyEntity p2 = new PropertyEntity();
		p2.setId(p2Id);
		p2.setName("Rishikesh Villa");
		p2.setSlug("rishikesh-villa");
		p2.setCity("Rishikesh");
		p2.setState("Uttarakhand");
		p2.setAddress("Shivpuri");
		p2.setPublished(true);

		UnitEntity u1 = new UnitEntity();
		u1.setId(UUID.randomUUID());
		u1.setPropertyId(p1Id);
		u1.setUnitType(UnitType.ENTIRE_VILLA);
		u1.setBaseGuests(4);
		u1.setMaxGuests(8);
		u1.setWeekdayPrice(new BigDecimal("20000.00"));
		u1.setWeekendPrice(new BigDecimal("24000.00"));

		PropertyReviewRepository.PropertyRatingProjection rating1 = new PropertyReviewRepository.PropertyRatingProjection() {
			@Override
			public UUID getPropertyId() {
				return p1Id;
			}

			@Override
			public Double getAvgRating() {
				return 4.92;
			}

			@Override
			public long getReviewCount() {
				return 6L;
			}
		};

		when(propRepo.findByPublishedTrue(Pageable.unpaged())).thenReturn(new PageImpl<>(List.of(p1, p2)));
		when(unitRepo.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(eq(List.of(p1Id))))
				.thenReturn(List.of(u1));
		when(mediaRepo.findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(eq(List.of(p1Id))))
				.thenReturn(List.of());
		when(reviewRepo.summarizeByPropertyIds(eq(List.of(p1Id)))).thenReturn(List.of(rating1));

		var page = ctrl.search(null, null, null, 2, 0, 0, null, null, null, null,
				null, "ratingDesc", null, null, null,
				new BigDecimal("29.0"), new BigDecimal("30.0"), new BigDecimal("79.0"), new BigDecimal("80.0"),
				Pageable.unpaged()).getBody();
		assertThat(page).isNotNull();
		assertThat(page.getContent()).hasSize(1);
		assertThat(page.getContent().get(0).averageRating()).isEqualTo(4.9);
		assertThat(page.getContent().get(0).reviewCount()).isEqualTo(6);

		when(propRepo.findAllById(any())).thenReturn(List.of(p1, p2));
		when(unitRepo.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(any())).thenReturn(List.of(u1));
		when(availRepo.findAvailableUnitIds(any(), any(), eq(2))).thenReturn(List.of(u1.getId()));
		when(pricingSvc.estimateStayBaseAndExtra(eq(u1), any(), any(), any(), eq(2)))
				.thenReturn(new BigDecimal("40000.00"));
		var shortlistSummaries = svc.getPublishedSummariesByIds(
				List.of(p1Id, p2Id), LocalDate.now(IST).plusDays(10), LocalDate.now(IST).plusDays(12), 2, 0);
		assertThat(shortlistSummaries).hasSize(1);
		assertThat(shortlistSummaries.get(0).stayTotal()).isEqualByComparingTo("40000.00");
		assertThat(svc.getPublishedSummariesByIds(List.of(), null, null, 2, 0)).isEmpty();
	}

	@Test
	void devSeederAlsoSeedsVerifiedHistoricalReviewsWhenEmpty() {
		UserRepository userRepo = mock(UserRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		TaxRuleRepository taxRepo = mock(TaxRuleRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		PropertyReviewRepository reviewRepo = mock(PropertyReviewRepository.class);
		StorageProperties sp = new StorageProperties();
		sp.setLocalRootDir(tempDir.toString());
		sp.setPublicMediaCdnBaseUrl("http://localhost:8080/media");

		PropertyEntity extraPublished = new PropertyEntity();
		extraPublished.setId(UUID.randomUUID());
		extraPublished.setSlug("corbett-extra");
		extraPublished.setName("Corbett Extra");
		extraPublished.setPublished(true);
		PropertyEntity extraDraft = new PropertyEntity();
		extraDraft.setId(UUID.randomUUID());
		extraDraft.setSlug("corbett-draft");
		extraDraft.setPublished(false);

		when(taxRepo.findAllByOrderByEffectiveFromDescMinNightlyTariffAsc()).thenReturn(List.of());
		when(couponRepo.findByCodeIgnoreCase(any())).thenReturn(Optional.empty());
		when(propRepo.findBySlug(any())).thenReturn(Optional.empty());
		when(propRepo.findAll()).thenReturn(List.of(extraPublished, extraDraft));
		when(userRepo.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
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
		when(mediaRepo.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(any())).thenReturn(List.of());
		when(reviewRepo.countByPropertyId(any())).thenReturn(0L);

		DevUttarakhandSeedRunner runner = new DevUttarakhandSeedRunner(
				userRepo, propRepo, unitRepo, mediaRepo, mealRepo, overrideRepo, taxRepo, couponRepo,
				new LocalStubStorageAdapter(sp), sp, new BCryptPasswordEncoder(), reviewRepo);
		runner.run(null);

		verify(reviewRepo, org.mockito.Mockito.times(12)).save(any(PropertyReviewEntity.class));
	}
}
