package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.service.HoldExpirySweeper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class BookingConcurrencyAndOutboxIT {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private PropertyRepository propertyRepository;

	@Autowired
	private UnitRepository unitRepository;

	@Autowired
	private TaxRuleRepository taxRuleRepository;

	@Autowired
	private BookingRepository bookingRepository;

	@Autowired
	private BookingHoldService holdService;

	@Autowired
	private HoldExpirySweeper holdExpirySweeper;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private ObjectMapper objectMapper;

	private UserEntity guest1;
	private UserEntity guest2;
	private String guest1Token;
	private String guest2Token;
	private UnitEntity entireVilla;
	private UnitEntity room1;
	private UnitEntity room2;
	private TaxRuleEntity createdTaxRule;

	@BeforeEach
	void setUpFixture() {
		createdTaxRule = null;
		String suffix = UUID.randomUUID().toString().substring(0, 6);
		UserEntity owner = createUser("Conc Owner", "+919500" + suffix.hashCode(), "owner-" + suffix + "@test.in", UserRole.OWNER);
		guest1 = createUser("Conc Guest 1", "+919510" + Math.abs(suffix.hashCode() % 900000), "g1-" + suffix + "@test.in", UserRole.GUEST);
		guest2 = createUser("Conc Guest 2", "+919520" + Math.abs(suffix.hashCode() % 900000), "g2-" + suffix + "@test.in", UserRole.GUEST);
		guest1Token = "Bearer " + jwtTokenProvider.generateAccessToken(guest1);
		guest2Token = "Bearer " + jwtTokenProvider.generateAccessToken(guest2);

		if (taxRuleRepository.count() == 0) {
			TaxRuleEntity slab = new TaxRuleEntity();
			slab.setMinNightlyTariff(BigDecimal.ZERO);
			slab.setGstPct(new BigDecimal("12.00"));
			slab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
			slab.setDescription("IT Slab");
			createdTaxRule = taxRuleRepository.save(slab);
		}

		PropertyEntity prop = new PropertyEntity();
		prop.setOwnerId(owner.getId());
		prop.setName("Concurrency Villa " + suffix);
		prop.setSlug("conc-villa-" + suffix);
		prop.setCity("Lonavala");
		prop.setState("Maharashtra");
		prop.setAddress("Plot 1");
		prop.setSecurityDepositDefault(new BigDecimal("5000.00"));
		prop.setPublished(true);
		prop = propertyRepository.save(prop);

		entireVilla = new UnitEntity();
		entireVilla.setPropertyId(prop.getId());
		entireVilla.setName("Entire Villa");
		entireVilla.setUnitType(UnitType.ENTIRE_VILLA);
		entireVilla.setBaseGuests(4);
		entireVilla.setMaxGuests(8);
		entireVilla.setWeekdayPrice(new BigDecimal("6000.00"));
		entireVilla.setWeekendPrice(new BigDecimal("7000.00"));
		entireVilla = unitRepository.save(entireVilla);

		room1 = createRoom(prop.getId(), entireVilla.getId(), "Room 1");
		room2 = createRoom(prop.getId(), entireVilla.getId(), "Room 2");
	}

	@AfterEach
	void cleanUpTaxRule() {
		if (createdTaxRule != null) {
			taxRuleRepository.delete(createdTaxRule);
		}
	}

	@Test
	void simultaneousHoldRaceAllowsExactlyOne201AndRejectsConcurrentWith409() throws Exception {
		String body = """
				{"unitId":"%s","checkIn":"2027-10-10","checkOut":"2027-10-12","adults":2,"children":0,"pets":0}
				""".formatted(room1.getId());

		CountDownLatch ready = new CountDownLatch(2);
		CountDownLatch start = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			Callable<Integer> call1 = () -> {
				ready.countDown();
				start.await();
				return mockMvc.perform(post("/api/v1/bookings/hold")
								.header(HttpHeaders.AUTHORIZATION, guest1Token)
								.header("Idempotency-Key", "idem-" + UUID.randomUUID())
								.contentType(MediaType.APPLICATION_JSON)
								.content(body))
						.andReturn().getResponse().getStatus();
			};
			Callable<Integer> call2 = () -> {
				ready.countDown();
				start.await();
				return mockMvc.perform(post("/api/v1/bookings/hold")
								.header(HttpHeaders.AUTHORIZATION, guest2Token)
								.header("Idempotency-Key", "idem-" + UUID.randomUUID())
								.contentType(MediaType.APPLICATION_JSON)
								.content(body))
						.andReturn().getResponse().getStatus();
			};

			Future<Integer> f1 = pool.submit(call1);
			Future<Integer> f2 = pool.submit(call2);
			ready.await();
			start.countDown();

			List<Integer> statuses = List.of(f1.get(), f2.get());
			assertThat(statuses).containsExactlyInAnyOrder(201, 409);
		}
		finally {
			pool.shutdownNow();
		}

		// Room 2 remains independently holdable on identical [Oct 10, Oct 12) dates
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guest2Token)
						.header("Idempotency-Key", "idem-room2-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2027-10-10","checkOut":"2027-10-12","adults":2,"children":0,"pets":0}
								""".formatted(room2.getId())))
				.andExpect(status().isCreated());

		// ENTIRE_VILLA is rejected with 409 Conflict when Room 1/2 are held
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guest1Token)
						.header("Idempotency-Key", "idem-villa-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2027-10-10","checkOut":"2027-10-12","adults":4,"children":0,"pets":0}
								""".formatted(entireVilla.getId())))
				.andExpect(status().isConflict());

		// Same-day turnover [Oct 12, Oct 14) succeeds cleanly on Room 1
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guest1Token)
						.header("Idempotency-Key", "idem-turnover-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2027-10-12","checkOut":"2027-10-14","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId())))
				.andExpect(status().isCreated());
	}

	@Test
	void entireVillaVsRoomRacePreventsDeadlocksAndIdempotencyAndSweeperWorkCleanly() throws Exception {
		// Concurrent ENTIRE_VILLA vs ROOM 2 race (deterministic unit_id ASC locking)
		CountDownLatch ready = new CountDownLatch(2);
		CountDownLatch start = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			List<Future<Integer>> results = new ArrayList<>();
			results.add(pool.submit(() -> {
				ready.countDown();
				start.await();
				return mockMvc.perform(post("/api/v1/bookings/hold")
								.header(HttpHeaders.AUTHORIZATION, guest1Token)
								.header("Idempotency-Key", "idem-ev-" + UUID.randomUUID())
								.contentType(MediaType.APPLICATION_JSON)
								.content("""
										{"unitId":"%s","checkIn":"2027-11-10","checkOut":"2027-11-12","adults":4,"children":0,"pets":0}
										""".formatted(entireVilla.getId())))
						.andReturn().getResponse().getStatus();
			}));
			results.add(pool.submit(() -> {
				ready.countDown();
				start.await();
				return mockMvc.perform(post("/api/v1/bookings/hold")
								.header(HttpHeaders.AUTHORIZATION, guest2Token)
								.header("Idempotency-Key", "idem-r2-" + UUID.randomUUID())
								.contentType(MediaType.APPLICATION_JSON)
								.content("""
										{"unitId":"%s","checkIn":"2027-11-10","checkOut":"2027-11-12","adults":2,"children":0,"pets":0}
										""".formatted(room2.getId())))
						.andReturn().getResponse().getStatus();
			}));
			ready.await();
			start.countDown();
			List<Integer> statuses = List.of(results.get(0).get(), results.get(1).get());
			assertThat(statuses).containsExactlyInAnyOrder(201, 409);
		}
		finally {
			pool.shutdownNow();
		}

		// Idempotency-Key replay & source-aware TTL + expiry sweeper
		String idemKey = "idem-direct-replay-" + UUID.randomUUID();
		String holdPayload = """
				{"unitId":"%s","checkIn":"2027-12-01","checkOut":"2027-12-03","adults":2,"children":0,"pets":0}
				""".formatted(room1.getId());

		MvcResult first = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guest1Token)
						.header("Idempotency-Key", idemKey)
						.contentType(MediaType.APPLICATION_JSON)
						.content(holdPayload))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.holdTtlMinutes").value(10))
				.andReturn();

		String bookingCode = objectMapper.readTree(first.getResponse().getContentAsString())
				.get("bookingCode").stringValue();

		// Replay returns same bookingCode with 200 OK
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guest1Token)
						.header("Idempotency-Key", idemKey)
						.contentType(MediaType.APPLICATION_JSON)
						.content(holdPayload))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bookingCode").value(bookingCode));

		// Backdate expiresAt and invoke sweeper -> transitions to EXPIRED & releases lock
		BookingEntity held = bookingRepository.findByBookingCode(bookingCode).orElseThrow();
		held.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));
		bookingRepository.saveAndFlush(held);

		int swept = holdExpirySweeper.expireStaleHolds();
		assertThat(swept).isGreaterThanOrEqualTo(1);
		assertThat(bookingRepository.findByBookingCode(bookingCode).orElseThrow().getStatus())
				.isEqualTo(BookingStatus.EXPIRED);

		// Same dates are now holdable via WHATSAPP 180-min TTL
		var waHold = holdService.createWhatsappHold(
				new BookingHoldRequest(room1.getId(), LocalDate.of(2027, 12, 1), LocalDate.of(2027, 12, 3),
						2, 0, 0, null, null, null, null, null),
				"wa-" + UUID.randomUUID(), guest2.getId(), 180);
		assertThat(waHold.response().holdTtlMinutes()).isEqualTo(180);
		assertThat(waHold.response().source()).isEqualTo(BookingSource.WHATSAPP);
		assertThat(waHold.response().paymentLinkUrl()).isNotBlank();
	}

	private UserEntity createUser(String name, String phone, String email, UserRole role) {
		UserEntity u = new UserEntity();
		u.setFullName(name);
		u.setPhone(phone);
		u.setEmail(email);
		u.setRole(role);
		u.setActive(true);
		return userRepository.save(u);
	}

	private UnitEntity createRoom(UUID propertyId, UUID parentId, String name) {
		UnitEntity r = new UnitEntity();
		r.setPropertyId(propertyId);
		r.setParentUnitId(parentId);
		r.setName(name);
		r.setUnitType(UnitType.ROOM);
		r.setBaseGuests(2);
		r.setMaxGuests(3);
		r.setWeekdayPrice(new BigDecimal("4000.00"));
		r.setWeekendPrice(new BigDecimal("5000.00"));
		return unitRepository.save(r);
	}
}
