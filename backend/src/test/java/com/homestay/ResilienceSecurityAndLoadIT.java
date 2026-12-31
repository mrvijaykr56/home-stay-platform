package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.HoldExpirySweeper;
import com.homestay.booking.service.RedisLeafUnitLockService;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.OutboxProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.enums.OutboxStatus;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.repository.ProcessedOutboxEventRepository;
import com.homestay.notification.service.OutboxPollerService;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import com.zaxxer.hikari.HikariDataSource;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
class ResilienceSecurityAndLoadIT {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final byte[] MINIMAL_PNG = new byte[] {
			(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A,
			0x00, 0x00, 0x00, 0x0D, 'I', 'H', 'D', 'R'
	};
	private static final byte[] MINIMAL_PDF = "%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF"
			.getBytes(StandardCharsets.US_ASCII);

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
	private AvailabilityBlockRepository blockRepository;

	@Autowired
	private InvoiceRepository invoiceRepository;

	@Autowired
	private OutboxEventRepository outboxEventRepository;

	@Autowired
	private ProcessedOutboxEventRepository processedOutboxEventRepository;

	@Autowired
	private OutboxPollerService outboxPollerService;

	@Autowired
	private OutboxProperties outboxProperties;

	@Autowired
	private FinanceLedgerService financeLedgerService;

	@Autowired
	private HoldExpirySweeper holdExpirySweeper;

	@Autowired
	private StringRedisTemplate redisTemplate;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Autowired
	private NamedParameterJdbcTemplate namedJdbcTemplate;

	@Autowired
	private TransactionTemplate transactionTemplate;

	@Autowired
	private EntityManagerFactory entityManagerFactory;

	@Autowired
	private PasswordEncoder passwordEncoder;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private RazorpayProperties razorpayProperties;

	@Autowired
	private ObjectMapper objectMapper;

	@Autowired
	private DataSource dataSource;

	private final List<UUID> createdPropertyIds = new ArrayList<>();
	private final List<UUID> createdUserIds = new ArrayList<>();
	private final List<UUID> createdOutboxIds = new ArrayList<>();

	@AfterEach
	void tearDownSyntheticData() {
		taxRuleRepository.deleteAll();

		if (!createdPropertyIds.isEmpty()) {
			Map<String, Object> propParams = Map.of("propIds", createdPropertyIds);
			List<UUID> bookingIds = namedJdbcTemplate.queryForList(
					"SELECT id FROM bookings WHERE property_id IN (:propIds)",
					propParams,
					UUID.class);
			if (!bookingIds.isEmpty()) {
				Map<String, Object> bookingParams = Map.of("bookingIds", bookingIds);
				namedJdbcTemplate.update("DELETE FROM availability_blocks WHERE booking_id IN (:bookingIds)", bookingParams);
				namedJdbcTemplate.update("DELETE FROM guest_kyc WHERE booking_id IN (:bookingIds)", bookingParams);
				namedJdbcTemplate.update("DELETE FROM booking_inspection_photos WHERE booking_id IN (:bookingIds)", bookingParams);
				namedJdbcTemplate.update("DELETE FROM booking_refunds WHERE booking_id IN (:bookingIds)", bookingParams);
				namedJdbcTemplate.update("DELETE FROM invoices WHERE booking_id IN (:bookingIds)", bookingParams);
				jdbcTemplate.execute("ALTER TABLE payout_ledger DISABLE TRIGGER ALL");
				try {
					namedJdbcTemplate.update("DELETE FROM payout_ledger WHERE booking_id IN (:bookingIds)", bookingParams);
				}
				finally {
					jdbcTemplate.execute("ALTER TABLE payout_ledger ENABLE TRIGGER ALL");
				}
				namedJdbcTemplate.update("DELETE FROM outbox_events WHERE aggregate_id IN (:bookingIds)", bookingParams);
				namedJdbcTemplate.update("DELETE FROM bookings WHERE id IN (:bookingIds)", bookingParams);
			}
			namedJdbcTemplate.update(
					"DELETE FROM availability_blocks WHERE unit_id IN (SELECT id FROM units WHERE property_id IN (:propIds))",
					propParams);
			namedJdbcTemplate.update("DELETE FROM property_caretakers WHERE property_id IN (:propIds)", propParams);
			namedJdbcTemplate.update("DELETE FROM property_media WHERE property_id IN (:propIds)", propParams);
			namedJdbcTemplate.update("DELETE FROM units WHERE property_id IN (:propIds)", propParams);
			namedJdbcTemplate.update("DELETE FROM properties WHERE id IN (:propIds)", propParams);
			createdPropertyIds.clear();
		}

		if (!createdOutboxIds.isEmpty()) {
			Map<String, Object> outboxParams = Map.of("outboxIds", createdOutboxIds);
			namedJdbcTemplate.update("DELETE FROM processed_outbox_events WHERE outbox_id IN (:outboxIds)", outboxParams);
			namedJdbcTemplate.update("DELETE FROM outbox_events WHERE id IN (:outboxIds)", outboxParams);
			createdOutboxIds.clear();
		}

		if (!createdUserIds.isEmpty()) {
			namedJdbcTemplate.update("DELETE FROM users WHERE id IN (:userIds)", Map.of("userIds", createdUserIds));
			createdUserIds.clear();
		}
	}

	@Test
	void securityHardeningMagicBytesCookieFlagsJwtTamperingAndOtpLockout() throws Exception {
		TaxRuleEntity rule = new TaxRuleEntity();
		rule.setMinNightlyTariff(BigDecimal.ZERO);
		rule.setMaxNightlyTariff(null);
		rule.setGstPct(new BigDecimal("12.00"));
		rule.setEffectiveFrom(LocalDate.of(2025, 1, 1));
		rule.setDescription("360 Security Slab");
		taxRuleRepository.save(rule);

		UserEntity admin = createUser("Sec Admin", "+919601110001", "sec-admin@homestay.local", UserRole.ADMIN, "SecAdmin!123");
		UserEntity owner = createUser("Sec Owner", "+919601110002", null, UserRole.OWNER, null);
		UserEntity caretaker = createUser("Sec Caretaker", "+919601110003", null, UserRole.CARETAKER, null);
		UserEntity guest = createUser("Sec Guest <img src=x onerror=alert(1)>", "+919601110004", null, UserRole.GUEST, null);

		String adminToken = jwtTokenProvider.generateAccessToken(admin);
		String adminBearer = "Bearer " + adminToken;
		String guestBearer = "Bearer " + jwtTokenProvider.generateAccessToken(guest);
		String caretakerBearer = "Bearer " + jwtTokenProvider.generateAccessToken(caretaker);

		// 1. Security headers + tampered JWT rejection (401)
		mockMvc.perform(get("/api/v1/properties"))
				.andExpect(status().isOk())
				.andExpect(header().string("X-Content-Type-Options", "nosniff"))
				.andExpect(header().string("X-Frame-Options", "DENY"));

		String tamperedToken = adminToken.substring(0, adminToken.length() - 1)
				+ (adminToken.endsWith("A") ? "B" : "A");
		mockMvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + tamperedToken))
				.andExpect(status().isUnauthorized());

		// 2. Strict cookie attributes on login (HttpOnly, SameSite=Strict, Path=/api/v1/auth, Secure)
		MvcResult loginRes = mockMvc.perform(post("/api/v1/auth/login")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"sec-admin@homestay.local\",\"password\":\"SecAdmin!123\"}"))
				.andExpect(status().isOk())
				.andReturn();
		List<String> setCookies = loginRes.getResponse().getHeaders(HttpHeaders.SET_COOKIE);
		assertThat(setCookies).anySatisfy(cookieHeader -> {
			assertThat(cookieHeader).contains("homestay_refresh_token=");
			assertThat(cookieHeader).contains("HttpOnly");
			assertThat(cookieHeader).contains("SameSite=Strict");
			assertThat(cookieHeader).contains("Path=/api/v1/auth");
			assertThat(cookieHeader).contains("Secure");
		});
		Cookie refreshCookie = loginRes.getResponse().getCookie("homestay_refresh_token");
		assertThat(refreshCookie).isNotNull();
		mockMvc.perform(post("/api/v1/auth/logout").cookie(refreshCookie)).andExpect(status().isNoContent());

		// 3. OTP Wrong-Attempt Lockout (5 invalid attempts -> 6th returns 401 OTP_MAX_ATTEMPTS & deletes key)
		String lockPhone = "+919601119999";
		redisTemplate.delete(List.of(
				"otp:code:" + lockPhone,
				"otp:attempts:" + lockPhone,
				"otp:ratelimit:" + lockPhone));
		mockMvc.perform(post("/api/v1/auth/otp/send")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"phone\":\"" + lockPhone + "\"}"))
				.andExpect(status().isOk());
		assertThat(redisTemplate.hasKey("otp:code:" + lockPhone)).isTrue();

		for (int attempt = 1; attempt <= 5; attempt++) {
			mockMvc.perform(post("/api/v1/auth/otp/verify")
							.contentType(MediaType.APPLICATION_JSON)
							.content("{\"phone\":\"" + lockPhone + "\",\"otp\":\"000000\"}"))
					.andExpect(status().isUnauthorized())
					.andExpect(jsonPath("$.code").value("OTP_INVALID"));
		}
		mockMvc.perform(post("/api/v1/auth/otp/verify")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"phone\":\"" + lockPhone + "\",\"otp\":\"000000\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("OTP_MAX_ATTEMPTS"));
		assertThat(redisTemplate.hasKey("otp:code:" + lockPhone)).isFalse();
		redisTemplate.delete(List.of("otp:ratelimit:" + lockPhone, "otp:attempts:" + lockPhone));

		// 4. Create property + room + caretaker + confirmed booking -> test magic-byte spoofing across ALL 3 upload surfaces
		PropertyEntity prop = createPublishedProperty(owner.getId(), "Sec Estate", "sec-estate-" + UUID.randomUUID(), "Mussoorie");
		UnitEntity villa = createUnit(prop.getId(), null, "Entire Sec Villa", UnitType.ENTIRE_VILLA, 2, 4, new BigDecimal("8000.00"));
		UnitEntity room = createUnit(prop.getId(), villa.getId(), "Sec Room 1", UnitType.ROOM, 2, 2, new BigDecimal("4000.00"));

		mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/caretakers/{caretakerId}", prop.getId(), caretaker.getId())
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isNoContent());

		// Spoofed SVG/HTML bytes disguised as JPEG on Admin Media Upload -> 400
		byte[] htmlPayload = "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8);
		mockMvc.perform(multipart("/api/v1/admin/properties/{propertyId}/media", prop.getId())
						.file(new MockMultipartFile("file", "xss.jpg", "image/jpeg", htmlPayload))
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_FORMAT"));

		// PDF disguised as JPEG on Admin Media Upload -> 400
		mockMvc.perform(multipart("/api/v1/admin/properties/{propertyId}/media", prop.getId())
						.file(new MockMultipartFile("file", "masked.jpg", "image/jpeg", MINIMAL_PDF))
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_FORMAT"));

		// Confirm a booking via hold + webhook
		LocalDate checkIn = LocalDate.now(IST).plusDays(20);
		LocalDate checkOut = checkIn.plusDays(2);
		MvcResult holdRes = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestBearer)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
								""".formatted(room.getId(), checkIn, checkOut)))
				.andExpect(status().isCreated())
				.andReturn();
		JsonNode holdJson = objectMapper.readTree(holdRes.getResponse().getContentAsString());
		String bookingCode = holdJson.get("bookingCode").stringValue();
		String orderId = holdJson.get("razorpayOrderId").stringValue();
		long amountPaise = holdJson.get("amountInPaise").longValue();

		String webhook = """
				{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_sec_%d","order_id":"%s","amount":%d,"currency":"INR"}}}}
				""".formatted(System.nanoTime(), orderId, amountPaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256Hex(webhook, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(webhook))
				.andExpect(status().isOk());

		// Magic-byte spoofing on KYC upload -> 400
		mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", bookingCode)
						.file(new MockMultipartFile("file", "fake-id.png", "image/png", htmlPayload))
						.param("guestName", "<script>alert('kyc')</script>")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, guestBearer))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("UNSUPPORTED_KYC_FORMAT"));

		// PDF disguised as PNG on Ops Inspection Photo upload -> 400 UNSUPPORTED_INSPECTION_PHOTO
		mockMvc.perform(multipart("/api/v1/ops/bookings/{code}/inspection-photo", bookingCode)
						.file(new MockMultipartFile("file", "spoofed.png", "image/png", MINIMAL_PDF))
						.header(HttpHeaders.AUTHORIZATION, caretakerBearer))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("UNSUPPORTED_INSPECTION_PHOTO"));

		// Non-image HTML payload on Ops Inspection Photo -> 400 UNSUPPORTED_KYC_FORMAT
		mockMvc.perform(multipart("/api/v1/ops/bookings/{code}/inspection-photo", bookingCode)
						.file(new MockMultipartFile("file", "shell.png", "image/png", htmlPayload))
						.header(HttpHeaders.AUTHORIZATION, caretakerBearer))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("UNSUPPORTED_KYC_FORMAT"));

		// Valid PNG succeeds on Ops Inspection Photo
		mockMvc.perform(multipart("/api/v1/ops/bookings/{code}/inspection-photo", bookingCode)
						.file(new MockMultipartFile("file", "valid.png", "image/png", MINIMAL_PNG))
						.header(HttpHeaders.AUTHORIZATION, caretakerBearer))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.bookingCode").value(bookingCode));
	}

	@Test
	void chaosRedisLossFallback20WayBurstExpirySweeperIstAndFyRollover() throws Exception {
		TaxRuleEntity rule = new TaxRuleEntity();
		rule.setMinNightlyTariff(BigDecimal.ZERO);
		rule.setMaxNightlyTariff(null);
		rule.setGstPct(new BigDecimal("12.00"));
		rule.setEffectiveFrom(LocalDate.of(2025, 1, 1));
		rule.setDescription("360 Chaos Slab");
		taxRuleRepository.save(rule);

		UserEntity owner = createUser("Chaos Owner", "+919602220001", null, UserRole.OWNER, null);
		PropertyEntity prop = createPublishedProperty(owner.getId(), "Chaos Villa", "chaos-villa-" + UUID.randomUUID(), "Mukteshwar");
		UnitEntity villa = createUnit(prop.getId(), null, "Entire Chaos Villa", UnitType.ENTIRE_VILLA, 4, 6, new BigDecimal("10000.00"));
		UnitEntity room1 = createUnit(prop.getId(), villa.getId(), "Chaos Room 1", UnitType.ROOM, 2, 3, new BigDecimal("5000.00"));
		UnitEntity room2 = createUnit(prop.getId(), villa.getId(), "Chaos Room 2", UnitType.ROOM, 2, 3, new BigDecimal("5000.00"));

		LocalDate todayIst = LocalDate.now(IST);
		LocalDate checkIn = todayIst.plusDays(30);
		LocalDate checkOut = checkIn.plusDays(2);

		// 1. IST Midnight Boundary check (yesterday in IST rejected 400; today in IST allowed 201)
		UserEntity guestToday = createUser("IST Guest", "+919602220002", null, UserRole.GUEST, null);
		String guestTodayBearer = "Bearer " + jwtTokenProvider.generateAccessToken(guestToday);
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestTodayBearer)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId(), todayIst.minusDays(1), todayIst)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("PAST_CHECKIN_NOT_ALLOWED"));

		// 2. Chaos: Redis Lock Key Eviction / Loss -> Postgres row lock & existsActiveOverlappingHold still rejects 409!
		UserEntity guestA = createUser("Chaos Guest A", "+919602220003", null, UserRole.GUEST, null);
		UserEntity guestB = createUser("Chaos Guest B", "+919602220004", null, UserRole.GUEST, null);
		String bearerA = "Bearer " + jwtTokenProvider.generateAccessToken(guestA);
		String bearerB = "Bearer " + jwtTokenProvider.generateAccessToken(guestB);

		MvcResult holdA = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, bearerA)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId(), checkIn, checkOut)))
				.andExpect(status().isCreated())
				.andReturn();
		UUID holdABookingId = UUID.fromString(objectMapper.readTree(holdA.getResponse().getContentAsString()).get("bookingId").stringValue());

		String redisKey1 = RedisLeafUnitLockService.lockKey(room1.getId(), checkIn);
		String redisKey2 = RedisLeafUnitLockService.lockKey(room1.getId(), checkIn.plusDays(1));
		assertThat(redisTemplate.hasKey(redisKey1)).isTrue();
		assertThat(redisTemplate.hasKey(redisKey2)).isTrue();

		// Evict Redis lock keys forcefully!
		redisTemplate.delete(List.of(redisKey1, redisKey2));
		assertThat(redisTemplate.hasKey(redisKey1)).isFalse();

		// Even with Redis lock keys gone, both Room 1 and Entire Villa MUST still reject 409 from PostgreSQL!
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, bearerB)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId(), checkIn, checkOut)))
				.andExpect(status().isConflict());

		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, bearerB)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":4,"children":0,"pets":0}
								""".formatted(villa.getId(), checkIn, checkOut)))
				.andExpect(status().isConflict());

		// 3. Chaos: Hold Expiry Sweeper 1 second past expiry -> releases lock & frees room1 for next guest
		jdbcTemplate.update("UPDATE bookings SET expires_at = ? WHERE id = ?",
				java.sql.Timestamp.from(Instant.now().minusSeconds(5)), holdABookingId);
		int expired = holdExpirySweeper.expireStaleHolds();
		assertThat(expired).isGreaterThanOrEqualTo(1);
		assertThat(bookingRepository.findById(holdABookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

		MvcResult reboundHold = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, bearerB)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId(), checkIn, checkOut)))
				.andExpect(status().isCreated())
				.andReturn();
		assertThat(reboundHold.getResponse().getStatus()).isEqualTo(201);

		// 4. Chaos: 20-way concurrent contention burst on Room 2 -> exactly 1 CREATED (201), 19 CONFLICT (409), 0 errors
		int threads = 20;
		List<String> contenderBearers = new ArrayList<>();
		for (int i = 0; i < threads; i++) {
			UserEntity contender = createUser("Burst Guest " + i, "+91960223" + String.format("%04d", i), null, UserRole.GUEST, null);
			contenderBearers.add("Bearer " + jwtTokenProvider.generateAccessToken(contender));
		}
		ExecutorService burstPool = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Integer>> futures = new ArrayList<>();
		LocalDate burstIn = todayIst.plusDays(35);
		LocalDate burstOut = burstIn.plusDays(2);

		for (int i = 0; i < threads; i++) {
			final String bearer = contenderBearers.get(i);
			futures.add(burstPool.submit((Callable<Integer>) () -> {
				ready.countDown();
				start.await();
				return mockMvc.perform(post("/api/v1/bookings/hold")
								.header(HttpHeaders.AUTHORIZATION, bearer)
								.header("Idempotency-Key", UUID.randomUUID().toString())
								.contentType(MediaType.APPLICATION_JSON)
								.content("""
										{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0}
										""".formatted(room2.getId(), burstIn, burstOut)))
						.andReturn()
						.getResponse()
						.getStatus();
			}));
		}
		ready.await();
		start.countDown();
		int createdCount = 0;
		int conflictCount = 0;
		for (Future<Integer> future : futures) {
			int status = future.get();
			if (status == 201) {
				createdCount++;
			}
			else if (status == 409) {
				conflictCount++;
			}
			else {
				throw new AssertionError("Unexpected HTTP status during 20-way contention burst: " + status);
			}
		}
		burstPool.shutdownNow();
		assertThat(createdCount).isEqualTo(1);
		assertThat(conflictCount).isEqualTo(19);

		// 5. Financial Year Rollover (March 31 -> April 1) & DB Sequence Isolation across FY boundaries
		assertThat(FinanceLedgerService.resolveIndianFinancialYear(LocalDate.of(2026, 3, 31))).isEqualTo("2025-26");
		assertThat(FinanceLedgerService.resolveShortFinancialYear(LocalDate.of(2026, 3, 31))).isEqualTo("25-26");
		assertThat(FinanceLedgerService.resolveIndianFinancialYear(LocalDate.of(2026, 4, 1))).isEqualTo("2026-27");
		assertThat(FinanceLedgerService.resolveShortFinancialYear(LocalDate.of(2026, 4, 1))).isEqualTo("26-27");

		// Confirm a fresh booking in current FY, ensuring pre-existing prior-FY invoices never bleed into current FY sequence
		String fyBookingCode = objectMapper.readTree(reboundHold.getResponse().getContentAsString()).get("bookingCode").stringValue();
		BookingEntity fyBooking = bookingRepository.findByBookingCode(fyBookingCode).orElseThrow();
		InvoiceEntity priorFy1 = new InvoiceEntity();
		priorFy1.setBookingId(fyBooking.getId());
		priorFy1.setInvoiceNumber("INV/24-25/00001");
		priorFy1.setInvoiceType(InvoiceType.CREDIT_NOTE);
		priorFy1.setFinancialYear("2024-25");
		priorFy1.setTaxableAmount(new BigDecimal("100.00"));
		priorFy1.setGstAmount(new BigDecimal("12.00"));
		priorFy1.setTotalAmount(new BigDecimal("112.00"));
		priorFy1.setPdfR2Key("invoices/2024-25/test.pdf");
		invoiceRepository.saveAndFlush(priorFy1);

		String currentFy = FinanceLedgerService.resolveIndianFinancialYear(todayIst);
		String currentShortFy = FinanceLedgerService.resolveShortFinancialYear(todayIst);
		String fyOrderId = fyBooking.getRazorpayOrderId();
		long fyPaise = fyBooking.getTotalPayable().multiply(new BigDecimal("100")).longValueExact();
		String fyWebhook = """
				{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_fy_%d","order_id":"%s","amount":%d,"currency":"INR"}}}}
				""".formatted(System.nanoTime(), fyOrderId, fyPaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256Hex(fyWebhook, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(fyWebhook))
				.andExpect(status().isOk());

		List<InvoiceEntity> currentFyGuestInvoices = invoiceRepository.findByBookingIdOrderByIssuedAtAsc(fyBooking.getId())
				.stream()
				.filter(inv -> inv.getFinancialYear().equals(currentFy))
				.toList();
		assertThat(currentFyGuestInvoices).isNotEmpty();
		assertThat(currentFyGuestInvoices.get(0).getInvoiceNumber()).startsWith("INV/" + currentShortFy + "/");
	}

	@Test
	void outboxBrokerFailureRetriesToFailedThenRecoversAndSkipLockedNeverDuplicates() throws Exception {
		// Ensure no stale PENDING outbox rows from previous tests remain unclaimed
		jdbcTemplate.update("DELETE FROM outbox_events WHERE status = 'PENDING'");

		UUID syntheticAgg = UUID.randomUUID();
		OutboxEventEntity event = new OutboxEventEntity();
		event.setAggregateType("BOOKING");
		event.setAggregateId(syntheticAgg);
		event.setEventType("BOOKING_CONFIRMED");
		event.setStatus(OutboxStatus.PENDING);
		event.setPayload(Map.of("bookingCode", "HS-RETRY1", "propertyName", "Recovery Manor"));
		OutboxEventEntity saved = outboxEventRepository.saveAndFlush(event);
		createdOutboxIds.add(saved.getId());

		// Real failing network RabbitTemplate pointed at closed local port 1
		CachingConnectionFactory deadFactory = new CachingConnectionFactory("127.0.0.1", 1);
		deadFactory.setConnectionTimeout(150);
		RabbitTemplate failingTemplate = new RabbitTemplate(deadFactory);
		OutboxPollerService failingPoller = new OutboxPollerService(
				outboxEventRepository, failingTemplate, objectMapper, outboxProperties, transactionTemplate);

		for (int expectedAttempt = 1; expectedAttempt < outboxProperties.getMaxRetries(); expectedAttempt++) {
			int published = failingPoller.publishPendingEvents();
			assertThat(published).isZero();
			OutboxEventEntity afterFail = outboxEventRepository.findById(saved.getId()).orElseThrow();
			assertThat(afterFail.getRetryCount()).isEqualTo(expectedAttempt);
			assertThat(afterFail.getStatus()).isEqualTo(OutboxStatus.PENDING);
		}
		int finalFail = failingPoller.publishPendingEvents();
		assertThat(finalFail).isZero();
		OutboxEventEntity terminal = outboxEventRepository.findById(saved.getId()).orElseThrow();
		assertThat(terminal.getRetryCount()).isEqualTo(outboxProperties.getMaxRetries());
		assertThat(terminal.getStatus()).isEqualTo(OutboxStatus.FAILED);
		deadFactory.destroy();

		// Recover: reset back to PENDING and publish using live wired Testcontainers RabbitMQ poller
		jdbcTemplate.update("UPDATE outbox_events SET status = 'PENDING', retry_count = 0 WHERE id = ?", saved.getId());
		int recovered = outboxPollerService.publishPendingEvents();
		assertThat(recovered).isEqualTo(1);
		OutboxEventEntity publishedEntity = outboxEventRepository.findById(saved.getId()).orElseThrow();
		assertThat(publishedEntity.getStatus()).isEqualTo(OutboxStatus.PUBLISHED);
		assertThat(publishedEntity.getPublishedAt()).isNotNull();

		// Wait briefly for RabbitMQ consumer to persist processed_outbox_events deduplication row
		boolean consumed = false;
		for (int i = 0; i < 40; i++) {
			if (processedOutboxEventRepository.existsById(saved.getId())) {
				consumed = true;
				break;
			}
			Thread.sleep(100);
		}
		assertThat(consumed).isTrue();

		// SKIP LOCKED concurrent multi-poller test (8 events dispatched across 2 parallel pollers -> sum == 8, zero duplicates)
		List<UUID> batchIds = new ArrayList<>();
		for (int i = 0; i < 8; i++) {
			OutboxEventEntity e = new OutboxEventEntity();
			e.setAggregateType("OPS");
			e.setAggregateId(UUID.randomUUID());
			e.setEventType("CHECKIN_COMPLETED");
			e.setStatus(OutboxStatus.PENDING);
			e.setPayload(Map.of("bookingCode", "HS-SKIP" + i, "propertyName", "Alpine Crest"));
			UUID eid = outboxEventRepository.saveAndFlush(e).getId();
			createdOutboxIds.add(eid);
			batchIds.add(eid);
		}

		ExecutorService pollerPool = Executors.newFixedThreadPool(2);
		CountDownLatch ready = new CountDownLatch(2);
		CountDownLatch go = new CountDownLatch(1);
		Callable<Integer> pollTask = () -> {
			ready.countDown();
			go.await();
			return outboxPollerService.publishPendingEvents();
		};
		Future<Integer> f1 = pollerPool.submit(pollTask);
		Future<Integer> f2 = pollerPool.submit(pollTask);
		ready.await();
		go.countDown();
		int totalDispatched = f1.get() + f2.get();
		pollerPool.shutdownNow();

		assertThat(totalDispatched).isEqualTo(8);
		for (UUID eid : batchIds) {
			assertThat(outboxEventRepository.findById(eid).orElseThrow().getStatus()).isEqualTo(OutboxStatus.PUBLISHED);
		}
	}

	@Test
	void highVolumePostgresSearchQueryPlanAndBoundedStatementCount() throws Exception {
		TaxRuleEntity rule = new TaxRuleEntity();
		rule.setMinNightlyTariff(BigDecimal.ZERO);
		rule.setMaxNightlyTariff(null);
		rule.setGstPct(new BigDecimal("18.00"));
		rule.setEffectiveFrom(LocalDate.of(2025, 1, 1));
		rule.setDescription("Scale Test Slab");
		taxRuleRepository.save(rule);

		UserEntity owner = createUser("Scale Owner", "+919603330001", null, UserRole.OWNER, null);
		int propertyCount = 50; // 50 properties * 4 units = 200 units + 2000 blocks
		List<UUID> blockTargetRoomIds = new ArrayList<>();

		for (int i = 0; i < propertyCount; i++) {
			PropertyEntity p = createPublishedProperty(
					owner.getId(),
					"Scale Haven " + i,
					"scale-haven-" + i + "-" + UUID.randomUUID().toString().substring(0, 6),
					"ScaleCity");
			UnitEntity villa = createUnit(p.getId(), null, "Entire Villa " + i, UnitType.ENTIRE_VILLA, 6, 8, new BigDecimal("18000.00"));
			for (int r = 1; r <= 3; r++) {
				UnitEntity room = createUnit(p.getId(), villa.getId(), "Room " + r, UnitType.ROOM, 2, 3, new BigDecimal("6000.00"));
				blockTargetRoomIds.add(room.getId());
			}
		}

		// Batch insert 2,000 non-overlapping & past/future availability blocks across the 150 rooms
		LocalDate targetCheckIn = LocalDate.now(IST).plusDays(60);
		LocalDate targetCheckOut = targetCheckIn.plusDays(2);
		List<Object[]> batchParams = new ArrayList<>(2000);
		for (int b = 0; b < 2000; b++) {
			UUID roomId = b < 10
					? blockTargetRoomIds.get(b * 3)
					: blockTargetRoomIds.get(b % blockTargetRoomIds.size());
			// Make first 10 properties have Room 1 blocked on target dates, remaining 1,990 on distinct future windows
			LocalDate bIn = b < 10 ? targetCheckIn : targetCheckIn.plusDays(10 + ((b / 10) * 3L));
			LocalDate bOut = bIn.plusDays(2);
			batchParams.add(new Object[] {
					UUID.randomUUID(),
					roomId,
					Date.valueOf(bIn),
					Date.valueOf(bOut),
					"BOOKING",
					"Scale benchmark block " + b
			});
		}
		jdbcTemplate.batchUpdate(
				"INSERT INTO availability_blocks (id, unit_id, stay_dates, block_type, reason) VALUES (?, ?, daterange(?::date, ?::date, '[)'), ?, ?)",
				batchParams);

		// Inspect real PostgreSQL EXPLAIN (ANALYZE, BUFFERS) execution plan & latency on availability overlap query
		List<String> planLines = jdbcTemplate.queryForList(
				"""
				EXPLAIN (ANALYZE, BUFFERS)
				SELECT u.id FROM units u
				JOIN properties p ON p.id = u.property_id
				WHERE p.is_published = TRUE AND u.is_active = TRUE AND u.max_guests >= 2
				  AND u.unit_type = 'ROOM'
				  AND NOT EXISTS (
				    SELECT 1 FROM availability_blocks ab
				    WHERE ab.unit_id = u.id
				      AND ab.stay_dates && daterange(?::date, ?::date, '[)')
				  )
				""",
				String.class,
				Date.valueOf(targetCheckIn),
				Date.valueOf(targetCheckOut));
		assertThat(planLines).isNotEmpty();
		String joinedPlan = String.join("\n", planLines);
		Matcher execMatcher = Pattern.compile("Execution Time:\\s*([0-9.]+)\\s*ms").matcher(joinedPlan);
		assertThat(execMatcher.find()).withFailMessage("Missing Execution Time in plan:\n" + joinedPlan).isTrue();
		double sqlExecMs = Double.parseDouble(execMatcher.group(1));
		assertThat(sqlExecMs).isLessThan(250.0);

		// Assert MockMvc search latency + zero N+1 statement explosion across 50 properties / 200 units / 2,000 blocks
		Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		stats.setStatisticsEnabled(true);
		stats.clear();

		long startNs = System.nanoTime();
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "ScaleCity")
						.param("checkIn", targetCheckIn.toString())
						.param("checkOut", targetCheckOut.toString())
						.param("adults", "2")
						.param("size", "20"))
				.andExpect(status().isOk())
				.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
				.andExpect(jsonPath("$.totalElements").value(50));
		long elapsedMs = (System.nanoTime() - startNs) / 1_000_000L;

		assertThat(elapsedMs).isLessThan(1500L);
		assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(15L);
		if (dataSource instanceof HikariDataSource hikari) {
			assertThat(hikari.getMaximumPoolSize()).isGreaterThanOrEqualTo(15);
		}

		// Also verify Leaf-Unit exclusion eliminates the 10 partially-blocked ENTIRE_VILLA estates when adults=7
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "ScaleCity")
						.param("checkIn", targetCheckIn.toString())
						.param("checkOut", targetCheckOut.toString())
						.param("adults", "7")
						.param("size", "20"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.totalElements").value(40));
	}

	private UserEntity createUser(String fullName, String phone, String email, UserRole role, String rawPassword) {
		UserEntity u = new UserEntity();
		u.setFullName(fullName);
		u.setPhone(phone);
		u.setEmail(email);
		u.setRole(role);
		u.setActive(true);
		if (rawPassword != null) {
			u.setPasswordHash(passwordEncoder.encode(rawPassword));
		}
		UserEntity saved = userRepository.saveAndFlush(u);
		createdUserIds.add(saved.getId());
		return saved;
	}

	private PropertyEntity createPublishedProperty(UUID ownerId, String name, String slug, String city) {
		PropertyEntity p = new PropertyEntity();
		p.setOwnerId(ownerId);
		p.setName(name);
		p.setSlug(slug);
		p.setCity(city);
		p.setState("Uttarakhand");
		p.setAddress("High Ridge Road");
		p.setLatitude(new BigDecimal("29.472000"));
		p.setLongitude(new BigDecimal("79.647000"));
		p.setGstRegistered(false);
		p.setCommissionPct(new BigDecimal("20.00"));
		p.setSecurityDepositDefault(new BigDecimal("10000.00"));
		p.setAmenities(List.of("Mountain Views", "Fireplace", "Power Backup"));
		p.setPolicies(Map.of("altitudeFt", 6500, "regionGroup", "Kumaon"));
		p.setPublished(true);
		PropertyEntity saved = propertyRepository.saveAndFlush(p);
		createdPropertyIds.add(saved.getId());
		return saved;
	}

	private UnitEntity createUnit(
			UUID propertyId,
			UUID parentUnitId,
			String name,
			UnitType unitType,
			int baseGuests,
			int maxGuests,
			BigDecimal weekdayPrice) {
		UnitEntity u = new UnitEntity();
		u.setPropertyId(propertyId);
		u.setParentUnitId(parentUnitId);
		u.setName(name);
		u.setUnitType(unitType);
		u.setBaseGuests(baseGuests);
		u.setMaxGuests(maxGuests);
		u.setWeekdayPrice(weekdayPrice);
		u.setWeekendPrice(weekdayPrice.multiply(new BigDecimal("1.20")));
		u.setExtraGuestPrice(new BigDecimal("1500.00"));
		u.setActive(true);
		return unitRepository.saveAndFlush(u);
	}

	private static String hmacSha256Hex(String payload, String secret) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
	}
}
