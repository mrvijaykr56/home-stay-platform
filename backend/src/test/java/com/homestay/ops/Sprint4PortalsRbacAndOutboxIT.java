package com.homestay.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.finance.repository.PayoutLedgerRepository;
import com.homestay.notification.service.NotificationDeliveryService;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.service.OutboxPollerService;
import com.homestay.notification.enums.OutboxStatus;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class Sprint4PortalsRbacAndOutboxIT {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private PropertyRepository propertyRepository;

	@Autowired
	private UnitRepository unitRepository;

	@Autowired
	private MealPlanRepository mealPlanRepository;

	@Autowired
	private TaxRuleRepository taxRuleRepository;

	@Autowired
	private BookingRepository bookingRepository;

	@Autowired
	private PayoutLedgerRepository payoutLedgerRepository;

	@Autowired
	private OutboxEventRepository outboxRepository;

	@Autowired
	private OutboxPollerService outboxPollerService;

	@Autowired
	private NotificationDeliveryService notificationDeliveryService;

	@Autowired
	private RazorpayProperties razorpayProperties;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private ObjectMapper objectMapper;

	private TaxRuleEntity createdTaxRule;

	@AfterEach
	void cleanUp() {
		if (createdTaxRule != null) {
			taxRuleRepository.delete(createdTaxRule);
			createdTaxRule = null;
		}
	}

	@Test
	void enforcesOwnerAndCaretakerIdorChecksRunsManualWhatsappFlowGstr8AndRabbitMqOutbox() throws Exception {
		String suffix = UUID.randomUUID().toString().substring(0, 6);
		int pSeed = Math.abs(suffix.hashCode() % 800000) + 100000;

		UserEntity admin = createUser("S4 Admin", "+919100" + pSeed, "s4admin-" + suffix + "@test.in", UserRole.ADMIN);
		UserEntity ownerA = createUser("Owner Alpha", "+919101" + pSeed, "ownera-" + suffix + "@test.in", UserRole.OWNER);
		UserEntity ownerB = createUser("Owner Beta", "+919102" + pSeed, "ownerb-" + suffix + "@test.in", UserRole.OWNER);
		UserEntity caretakerA = createUser("Caretaker One", "+919103" + pSeed, null, UserRole.CARETAKER);
		UserEntity guest = createUser("Traveler One", "+919104" + pSeed, "guest-" + suffix + "@test.in", UserRole.GUEST);

		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);
		String ownerAToken = "Bearer " + jwtTokenProvider.generateAccessToken(ownerA);
		String caretakerAToken = "Bearer " + jwtTokenProvider.generateAccessToken(caretakerA);
		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);

		if (taxRuleRepository.count() == 0) {
			TaxRuleEntity slab = new TaxRuleEntity();
			slab.setMinNightlyTariff(BigDecimal.ZERO);
			slab.setGstPct(new BigDecimal("12.00"));
			slab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
			slab.setDescription("Sprint4 Test Slab");
			createdTaxRule = taxRuleRepository.save(slab);
		}

		// Property A (Owner A, Section 52 gstRegistered=true) + Entire Villa + 2 child ROOM units + Meal Plan
		PropertyEntity propA = createProperty(ownerA.getId(), "Cliffhouse Alpha " + suffix, "cliff-alpha-" + suffix, true);
		UnitEntity villaA = createUnit(propA.getId(), null, "Entire Cliffhouse", UnitType.ENTIRE_VILLA, "12000.00");
		UnitEntity roomA1 = createUnit(propA.getId(), villaA.getId(), "Suite A1", UnitType.ROOM, "5000.00");
		UnitEntity roomA2 = createUnit(propA.getId(), villaA.getId(), "Suite A2", UnitType.ROOM, "5000.00");

		MealPlanEntity mealA = new MealPlanEntity();
		mealA.setPropertyId(propA.getId());
		mealA.setName("All Inclusive Veg/Chef");
		mealA.setVegAdultPrice(new BigDecimal("1000.00"));
		mealA.setNonVegAdultPrice(new BigDecimal("1200.00"));
		mealA.setChildPrice(new BigDecimal("500.00"));
		mealA = mealPlanRepository.save(mealA);

		// Property B (Owner B, gstRegistered=false) for cross-tenant IDOR probes
		PropertyEntity propB = createProperty(ownerB.getId(), "Retreat Beta " + suffix, "retreat-beta-" + suffix, false);
		UnitEntity roomB1 = createUnit(propB.getId(), null, "Room B1", UnitType.ROOM, "4500.00");

		// Assign Caretaker A strictly to Property A
		mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/caretakers", propA.getId())
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"caretakerPhone":"%s","caretakerName":"Caretaker One"}
								""".formatted(caretakerA.getPhone())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.caretakerId").value(caretakerA.getId().toString()));

		// 1. Admin creates manual WHATSAPP booking on Suite A1 (2028-05-10 to 2028-05-12, TTL 180m) + confirms via webhook
		MvcResult manualRes = mockMvc.perform(post("/api/v1/admin/bookings/manual")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "unitId": "%s",
								  "guestPhone": "%s",
								  "guestName": "Traveler One",
								  "checkIn": "2028-05-10",
								  "checkOut": "2028-05-12",
								  "adults": 2,
								  "children": 1,
								  "pets": 0,
								  "mealPlanId": "%s",
								  "holdTtlMinutes": 180
								}
								""".formatted(roomA1.getId(), guest.getPhone(), mealA.getId())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.source").value("WHATSAPP"))
				.andExpect(jsonPath("$.holdTtlMinutes").value(180))
				.andExpect(jsonPath("$.paymentLinkUrl").isNotEmpty())
				.andReturn();

		JsonNode manualJson = objectMapper.readTree(manualRes.getResponse().getContentAsString());
		String bookingCodeA = manualJson.get("bookingCode").stringValue();
		String orderIdA = manualJson.get("razorpayOrderId").stringValue();
		long paiseA = manualJson.get("amountInPaise").asLong();

		// Guest cannot call Admin or Ops endpoints -> 403 Forbidden
		mockMvc.perform(post("/api/v1/admin/bookings/manual")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"unitId\":\"%s\",\"guestPhone\":\"+919999888877\",\"checkIn\":\"2028-06-01\",\"checkOut\":\"2028-06-03\",\"adults\":2,\"children\":0,\"pets\":0,\"holdTtlMinutes\":120}"
								.formatted(roomA2.getId())))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/ops/today")
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isForbidden());

		// Confirm booking A via Razorpay webhook
		String webhookA = """
				{
				  "event": "payment.captured",
				  "payload": {
				    "payment": {
				      "entity": {
				        "id": "%s",
				        "order_id": "%s",
				        "amount": %d
				      }
				    }
				  }
				}
				""".formatted("pay_s4_" + suffix, orderIdA, paiseA);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256(webhookA, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(webhookA))
				.andExpect(status().isOk());

		// Create & confirm a booking on Property B (for Caretaker IDOR check)
		BookingEntity holdB = createAndConfirmBooking(adminToken, roomB1.getId(), guest.getId(), "2028-05-10", "2028-05-12", suffix + "b");

		// 2. Owner A Portal + Cross-Owner IDOR checks
		mockMvc.perform(get("/api/v1/owner/dashboard")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.propertyCount").value(1))
				.andExpect(jsonPath("$.upcomingCheckIns[0].bookingCode").value(bookingCodeA));

		// Owner A targeting Owner B property/calendar/blocks/payouts -> 403 Forbidden
		mockMvc.perform(get("/api/v1/owner/calendar")
						.param("propertyId", propB.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isForbidden());
		mockMvc.perform(post("/api/v1/owner/blocks")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","startDate":"2028-05-20","endDate":"2028-05-22","reason":"Probe"}
								""".formatted(roomB1.getId())))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/owner/payouts")
						.param("ownerId", ownerB.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isForbidden());

		// Owner A blocking ENTIRE_VILLA when Suite A1 is already booked on [May 10, May 12) -> 409 Conflict
		mockMvc.perform(post("/api/v1/owner/blocks")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","startDate":"2028-05-10","endDate":"2028-05-12","reason":"Diwali family"}
								""".formatted(villaA.getId())))
				.andExpect(status().isConflict());

		// Owner A blocks ENTIRE_VILLA on open dates [May 20, May 22) -> creates 2 leaf ROOM blocks, then deletes one
		MvcResult blockRes = mockMvc.perform(post("/api/v1/owner/blocks")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","startDate":"2028-05-20","endDate":"2028-05-22","reason":"Maintenance repaint"}
								""".formatted(villaA.getId())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.length()").value(2))
				.andReturn();
		String firstBlockId = objectMapper.readTree(blockRes.getResponse().getContentAsString()).get(0).get("id").stringValue();

		mockMvc.perform(delete("/api/v1/owner/blocks/{id}", firstBlockId)
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isNoContent());

		mockMvc.perform(get("/api/v1/owner/payouts")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.entries.length()").value(1))
				.andExpect(jsonPath("$.totalNetPayout").isNumber());

		mockMvc.perform(get("/api/v1/owner/payouts/export")
						.header(HttpHeaders.AUTHORIZATION, ownerAToken))
				.andExpect(status().isOk())
				.andExpect(content().contentType("text/csv"));

		// 3. Caretaker A Ops flow + Unassigned Property B IDOR checks + 5-min signed KYC URL
		mockMvc.perform(get("/api/v1/ops/today")
						.param("date", "2028-05-10")
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.arrivals.length()").value(1))
				.andExpect(jsonPath("$.arrivals[0].bookingCode").value(bookingCodeA))
				.andExpect(jsonPath("$.mealHeadcounts.vegAdults").value(2))
				.andExpect(jsonPath("$.mealHeadcounts.children").value(1));

		// Caretaker A accessing unassigned Property B -> 403 Forbidden
		mockMvc.perform(get("/api/v1/ops/today")
						.param("propertyId", propB.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/ops/bookings/{code}", holdB.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isForbidden());

		byte[] pngBytes = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2};
		MockMultipartFile kycFile = new MockMultipartFile("file", "passport.png", "image/png", pngBytes);

		// Guest uploads KYC for unassigned Property B; Caretaker A probing its 5-min signed URL receives 403 Forbidden
		MvcResult kycBRes = mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", holdB.getBookingCode())
						.file(kycFile)
						.param("guestName", "Beta Guest")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isCreated())
				.andReturn();
		String kycBId = objectMapper.readTree(kycBRes.getResponse().getContentAsString()).get("id").stringValue();
		mockMvc.perform(get("/api/v1/ops/kyc/{id}/signed-url", kycBId)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isForbidden());

		MvcResult kycUpload = mockMvc.perform(multipart("/api/v1/ops/bookings/{code}/kyc", bookingCodeA)
						.file(kycFile)
						.param("guestName", "Traveler One")
						.param("idType", "PASSPORT")
						.param("foreignNational", "false")
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isCreated())
				.andReturn();
		String kycId = objectMapper.readTree(kycUpload.getResponse().getContentAsString()).get("id").stringValue();

		mockMvc.perform(get("/api/v1/ops/kyc/{id}/signed-url", kycId)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.expiresInSeconds").value(300))
				.andExpect(jsonPath("$.url").isNotEmpty());

		mockMvc.perform(post("/api/v1/ops/kyc/{id}/verify", kycId)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.verified").value(true));

		mockMvc.perform(post("/api/v1/ops/bookings/{code}/checkin", bookingCodeA)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CHECKED_IN"));

		MockMultipartFile inspFile = new MockMultipartFile("file", "pool.png", "image/png", pngBytes);
		MvcResult inspResult = mockMvc.perform(multipart("/api/v1/ops/bookings/{code}/inspection-photo", bookingCodeA)
						.file(inspFile)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.photoId").isNotEmpty())
				.andExpect(jsonPath("$.objectKey").isNotEmpty())
				.andReturn();
		String inspPhotoId = objectMapper.readTree(inspResult.getResponse().getContentAsString())
				.get("photoId").stringValue();

		mockMvc.perform(get("/api/v1/ops/bookings/{code}", bookingCodeA)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.inspectionPhotos[0].photoId").value(inspPhotoId));

		mockMvc.perform(get("/api/v1/ops/inspection-photos/{id}/signed-url", inspPhotoId)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.expiresInSeconds").value(300))
				.andExpect(jsonPath("$.url").isNotEmpty());

		mockMvc.perform(post("/api/v1/ops/bookings/{code}/checkout", bookingCodeA)
						.header(HttpHeaders.AUTHORIZATION, caretakerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"roomCleaned":true,"poolChecked":true,"keysReturned":true,"linenCount":4,"damageReported":false,"damageNotes":"All clear"}
								"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("COMPLETED"));

		// 4. Admin Finance Settlement Marking & Section 52 GSTR-8 JSON/CSV Export
		BookingEntity bookingA = bookingRepository.findByBookingCode(bookingCodeA).orElseThrow();
		UUID ledgerIdA = payoutLedgerRepository.findByBookingIdOrderByCreatedAtAsc(bookingA.getId()).get(0).getId();

		mockMvc.perform(patch("/api/v1/admin/finance/ledger/{id}/settle", ledgerIdA)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"settlementReference\":\"NEFT-2028-001\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.settlementStatus").value("SETTLED"))
				.andExpect(jsonPath("$.settlementReference").value("NEFT-2028-001"));

		String currentMonth = YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();
		mockMvc.perform(get("/api/v1/admin/finance/gstr8")
						.param("month", currentMonth)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.rows[?(@.bookingCode=='%s')].netTaxableValue", bookingCodeA).value(hasItem(15000.0)))
				.andExpect(jsonPath("$.rows[?(@.bookingCode=='%s')].totalTcsAmount", bookingCodeA).value(hasItem(75.0)))
				.andExpect(jsonPath("$.totalTcsDeducted").isNumber());

		mockMvc.perform(get("/api/v1/admin/finance/gstr8")
						.param("month", currentMonth)
						.param("format", "csv")
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isOk())
				.andExpect(content().contentType("text/csv"));

		// 5. Transactional Outbox Poller -> RabbitMQ -> WhatsApp & Email Consumers
		notificationDeliveryService.clearRecentDeliveries();
		int published = outboxPollerService.publishPendingEvents();
		assertThat(published).isGreaterThanOrEqualTo(3);

		List<OutboxEventEntity> remainingPending = outboxRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING);
		assertThat(remainingPending).isEmpty();

		long deadline = System.currentTimeMillis() + Duration.ofSeconds(10).toMillis();
		while (System.currentTimeMillis() < deadline
				&& notificationDeliveryService.getRecentDeliveries().size() < 4) {
			Thread.sleep(100);
		}
		assertThat(notificationDeliveryService.getRecentDeliveries())
				.anyMatch(d -> "WHATSAPP".equals(d.channel()))
				.anyMatch(d -> "EMAIL".equals(d.channel()));
	}

	private BookingEntity createAndConfirmBooking(
			String adminToken,
			UUID unitId,
			UUID guestId,
			String checkIn,
			String checkOut,
			String keySuffix) throws Exception {
		UserEntity g = userRepository.findById(guestId).orElseThrow();
		MvcResult res = mockMvc.perform(post("/api/v1/admin/bookings/manual")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","guestPhone":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0,"holdTtlMinutes":90}
								""".formatted(unitId, g.getPhone(), checkIn, checkOut)))
				.andExpect(status().isCreated())
				.andReturn();
		JsonNode j = objectMapper.readTree(res.getResponse().getContentAsString());
		String code = j.get("bookingCode").stringValue();
		String orderId = j.get("razorpayOrderId").stringValue();
		long paise = j.get("amountInPaise").asLong();
		String body = """
				{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_%s","order_id":"%s","amount":%d}}}}
				""".formatted(keySuffix, orderId, paise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256(body, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(body))
				.andExpect(status().isOk());
		return bookingRepository.findByBookingCode(code).orElseThrow();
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

	private PropertyEntity createProperty(UUID ownerId, String name, String slug, boolean gstReg) {
		PropertyEntity p = new PropertyEntity();
		p.setOwnerId(ownerId);
		p.setName(name);
		p.setSlug(slug);
		p.setCity("Lonavala");
		p.setState("Maharashtra");
		p.setAddress("Ridge Lane");
		p.setGstRegistered(gstReg);
		p.setGstin(gstReg ? "27ABCDE1234F1Z5" : null);
		p.setCommissionPct(new BigDecimal("20.00"));
		p.setSecurityDepositDefault(new BigDecimal("5000.00"));
		p.setPublished(true);
		return propertyRepository.save(p);
	}

	private UnitEntity createUnit(UUID propId, UUID parentId, String name, UnitType type, String price) {
		UnitEntity u = new UnitEntity();
		u.setPropertyId(propId);
		u.setParentUnitId(parentId);
		u.setName(name);
		u.setUnitType(type);
		u.setBaseGuests(2);
		u.setMaxGuests(4);
		u.setWeekdayPrice(new BigDecimal(price));
		u.setWeekendPrice(new BigDecimal(price));
		return unitRepository.save(u);
	}

	private static String hmacSha256(String body, String secret) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
	}
}
