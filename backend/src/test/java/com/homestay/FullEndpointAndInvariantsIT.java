package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.pricing.repository.TaxRuleRepository;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
class FullEndpointAndInvariantsIT {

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
	private PasswordEncoder passwordEncoder;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private RazorpayProperties razorpayProperties;

	@Autowired
	private EntityManagerFactory entityManagerFactory;

	@Autowired
	private ObjectMapper objectMapper;

	@AfterEach
	void cleanupTaxRules() {
		taxRuleRepository.deleteAll();
	}

	@Test
	void verifiesEveryRemainingControllerEndpointIdorGistConflictsAndBoundedQueryCounts() throws Exception {
		// 1. Actuator health & info
		mockMvc.perform(get("/actuator/health"))
				.andExpect(status().isOk());
		mockMvc.perform(get("/actuator/info"))
				.andExpect(status().isUnauthorized());

		UserEntity admin = createUser("Admin Matrix", "+919701110001", "admin-matrix@homestay.local", UserRole.ADMIN, "SecretAdmin!123");
		UserEntity ownerA = createUser("Owner Alpha", "+919701110002", "owner-a-matrix@homestay.local", UserRole.OWNER, "SecretOwner!123");
		UserEntity ownerB = createUser("Owner Beta", "+919701110003", "owner-b-matrix@homestay.local", UserRole.OWNER, "SecretOwner!123");
		UserEntity caretaker = createUser("Caretaker One", "+919701110004", null, UserRole.CARETAKER, null);
		UserEntity guestA = createUser("Guest A", "+919701110005", null, UserRole.GUEST, null);
		UserEntity guestB = createUser("Guest B", "+919701110006", null, UserRole.GUEST, null);

		// 2. AuthController: POST /login, wrong password 401, GET /me, POST /logout
		mockMvc.perform(post("/api/v1/auth/login")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"admin-matrix@homestay.local\",\"password\":\"WrongPass\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));

		MvcResult loginRes = mockMvc.perform(post("/api/v1/auth/login")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"admin-matrix@homestay.local\",\"password\":\"SecretAdmin!123\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").isNotEmpty())
				.andExpect(jsonPath("$.user.role").value("ADMIN"))
				.andReturn();
		String adminAccessToken = objectMapper.readTree(loginRes.getResponse().getContentAsString())
				.get("accessToken").stringValue();
		Cookie refreshCookie = loginRes.getResponse().getCookie("homestay_refresh_token");
		assertThat(refreshCookie).isNotNull();

		String adminBearer = "Bearer " + adminAccessToken;
		String ownerABearer = "Bearer " + jwtTokenProvider.generateAccessToken(ownerA);
		String ownerBBearer = "Bearer " + jwtTokenProvider.generateAccessToken(ownerB);
		String guestABearer = "Bearer " + jwtTokenProvider.generateAccessToken(guestA);
		String guestBBearer = "Bearer " + jwtTokenProvider.generateAccessToken(guestB);

		mockMvc.perform(get("/api/v1/auth/me"))
				.andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.email").value("admin-matrix@homestay.local"));
		mockMvc.perform(get("/actuator/info").header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk());

		mockMvc.perform(post("/api/v1/auth/logout").cookie(refreshCookie))
				.andExpect(status().isNoContent());
		mockMvc.perform(post("/api/v1/auth/refresh").cookie(refreshCookie))
				.andExpect(status().isUnauthorized());

		// 3. AdminPropertyController: POST, GET /{id}, PUT /{id}, Caretaker assign/unassign
		MvcResult createPropRes = mockMvc.perform(post("/api/v1/admin/properties")
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "ownerId": "%s",
								  "name": "Binsar Pine Crest",
								  "slug": "binsar-pine-crest",
								  "city": "Almora",
								  "state": "Uttarakhand",
								  "address": "Kasardevi Loop",
								  "latitude": 29.6311,
								  "longitude": 79.6602,
								  "gstRegistered": false,
								  "gstin": null,
								  "commissionPct": 20.00,
								  "securityDepositDefault": 10000.00,
								  "amenities": ["Snow Views", "Fireplace", "Chef on Call"],
								  "policies": {"altitudeFt": 6200, "regionGroup": "Kumaon"}
								}
								""".formatted(ownerA.getId())))
				.andExpect(status().isCreated())
				.andReturn();
		UUID propertyId = UUID.fromString(objectMapper.readTree(createPropRes.getResponse().getContentAsString())
				.get("id").stringValue());

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.slug").value("binsar-pine-crest"));

		mockMvc.perform(put("/api/v1/admin/properties/{propertyId}", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "ownerId": "%s",
								  "name": "Binsar Pine Crest Sanctuary",
								  "slug": "binsar-pine-crest",
								  "city": "Almora",
								  "state": "Uttarakhand",
								  "address": "Kasardevi Ridge Top",
								  "latitude": 29.6311,
								  "longitude": 79.6602,
								  "gstRegistered": false,
								  "gstin": null,
								  "commissionPct": 22.00,
								  "securityDepositDefault": 12000.00,
								  "amenities": ["Snow Views", "Fireplace", "Chef on Call"],
								  "policies": {"altitudeFt": 6200, "regionGroup": "Kumaon"}
								}
								""".formatted(ownerA.getId())))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("Binsar Pine Crest Sanctuary"))
				.andExpect(jsonPath("$.policies.altitudeFt").value(6200));

		mockMvc.perform(patch("/api/v1/admin/properties/{propertyId}/publish", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"published\":true}"))
				.andExpect(status().isOk());

		mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/caretakers/{caretakerId}",
						propertyId, caretaker.getId())
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isNoContent());

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}/caretakers", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].caretakerId").value(caretaker.getId().toString()));

		mockMvc.perform(delete("/api/v1/admin/properties/{propertyId}/caretakers/{caretakerId}",
						propertyId, caretaker.getId())
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isNoContent());

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}/caretakers", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(0));

		// Re-assign via phone POST for ops roster check
		mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/caretakers", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"caretakerPhone":"%s","caretakerName":"Caretaker One"}
								""".formatted(caretaker.getPhone())))
				.andExpect(status().isCreated());

		// 4. Units GET / PUT / PATCH + MealPlans GET / PUT / PATCH + Media GET / LocalMediaController /media/**
		MvcResult villaUnitRes = mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/units", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"parentUnitId":null,"name":"Entire Binsar Villa","unitType":"ENTIRE_VILLA","baseGuests":4,"maxGuests":6,"weekdayPrice":12000.00,"weekendPrice":15000.00,"extraGuestPrice":1500.00}
								"""))
				.andExpect(status().isCreated())
				.andReturn();
		UUID villaUnitId = UUID.fromString(objectMapper.readTree(villaUnitRes.getResponse().getContentAsString()).get("id").stringValue());

		MvcResult roomUnitRes = mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/units", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"parentUnitId":"%s","name":"Cedar Suite","unitType":"ROOM","baseGuests":2,"maxGuests":3,"weekdayPrice":6000.00,"weekendPrice":7500.00,"extraGuestPrice":1200.00}
								""".formatted(villaUnitId)))
				.andExpect(status().isCreated())
				.andReturn();
		UUID roomUnitId = UUID.fromString(objectMapper.readTree(roomUnitRes.getResponse().getContentAsString()).get("id").stringValue());

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}/units", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(2));

		mockMvc.perform(put("/api/v1/admin/units/{unitId}", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"parentUnitId":"%s","name":"Cedar Valley Suite","unitType":"ROOM","baseGuests":2,"maxGuests":3,"weekdayPrice":6200.00,"weekendPrice":7600.00,"extraGuestPrice":1200.00}
								""".formatted(villaUnitId)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("Cedar Valley Suite"));

		mockMvc.perform(patch("/api/v1/admin/units/{unitId}/active", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"active\":false}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.active").value(false));
		mockMvc.perform(patch("/api/v1/admin/units/{unitId}/active", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"active\":true}"))
				.andExpect(status().isOk());

		MvcResult mealRes = mockMvc.perform(post("/api/v1/admin/properties/{propertyId}/meal-plans", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"name":"Kumaoni Dining","vegAdultPrice":1100.00,"nonVegAdultPrice":1400.00,"jainAdultPrice":1050.00,"childPrice":650.00}
								"""))
				.andExpect(status().isCreated())
				.andReturn();
		UUID mealId = UUID.fromString(objectMapper.readTree(mealRes.getResponse().getContentAsString()).get("id").stringValue());

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}/meal-plans", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].id").value(mealId.toString()));

		mockMvc.perform(put("/api/v1/admin/meal-plans/{mealPlanId}", mealId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"name":"Kumaoni Royal Dining","vegAdultPrice":1200.00,"nonVegAdultPrice":1500.00,"jainAdultPrice":1100.00,"childPrice":700.00}
								"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("Kumaoni Royal Dining"));

		mockMvc.perform(patch("/api/v1/admin/meal-plans/{mealPlanId}/active", mealId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"active\":false}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.active").value(false));
		mockMvc.perform(patch("/api/v1/admin/meal-plans/{mealPlanId}/active", mealId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"active\":true}"))
				.andExpect(status().isOk());

		byte[] pngBytes = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
		MvcResult mediaUploadRes = mockMvc.perform(multipart("/api/v1/admin/properties/{propertyId}/media", propertyId)
						.file(new MockMultipartFile("file", "hero.png", "image/png", pngBytes))
						.param("caption", "Binsar Exterior")
						.param("displayOrder", "0")
						.param("hero", "true")
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isCreated())
				.andReturn();
		String mediaKey = objectMapper.readTree(mediaUploadRes.getResponse().getContentAsString()).get("r2Key").stringValue();

		mockMvc.perform(get("/api/v1/admin/properties/{propertyId}/media", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1));

		mockMvc.perform(get("/media/" + mediaKey))
				.andExpect(status().isOk())
				.andExpect(content().contentType(MediaType.IMAGE_PNG));
		mockMvc.perform(get("/media/%2e%2e/private-kyc/secret.png"))
				.andExpect(status().isBadRequest());

		// 5. Coupons GET / PUT / PATCH + TaxRules GET / PUT / DELETE + GIST 409 overlaps
		String couponCode = "MATRIX" + UUID.randomUUID().toString().substring(0, 5).toUpperCase();
		MvcResult couponRes = mockMvc.perform(post("/api/v1/admin/coupons")
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "code": "%s",
								  "discountType": "PERCENTAGE",
								  "discountValue": 10.00,
								  "maxDiscount": 2500.00,
								  "minBookingValue": 4000.00,
								  "validFrom": "2026-01-01T00:00:00Z",
								  "validUntil": "2029-01-01T00:00:00Z",
								  "usageLimit": 50
								}
								""".formatted(couponCode)))
				.andExpect(status().isCreated())
				.andReturn();
		UUID couponId = UUID.fromString(objectMapper.readTree(couponRes.getResponse().getContentAsString()).get("id").stringValue());

		mockMvc.perform(get("/api/v1/admin/coupons").header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk());
		mockMvc.perform(put("/api/v1/admin/coupons/{couponId}", couponId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "code": "%s",
								  "discountType": "FLAT",
								  "discountValue": 1200.00,
								  "maxDiscount": null,
								  "minBookingValue": 4000.00,
								  "validFrom": "2026-01-01T00:00:00Z",
								  "validUntil": "2029-01-01T00:00:00Z",
								  "usageLimit": 75
								}
								""".formatted(couponCode)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.discountType").value("FLAT"));
		mockMvc.perform(patch("/api/v1/admin/coupons/{couponId}/active", couponId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"active\":false}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.active").value(false));

		MvcResult taxRes = mockMvc.perform(post("/api/v1/admin/tax-rules")
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"minNightlyTariff":0.00,"maxNightlyTariff":7500.00,"gstPct":12.00,"effectiveFrom":"2026-01-01","effectiveTo":null,"description":"Standard 12%"}
								"""))
				.andExpect(status().isCreated())
				.andReturn();
		UUID taxId = UUID.fromString(objectMapper.readTree(taxRes.getResponse().getContentAsString()).get("id").stringValue());

		mockMvc.perform(post("/api/v1/admin/tax-rules")
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"minNightlyTariff":5000.00,"maxNightlyTariff":9000.00,"gstPct":18.00,"effectiveFrom":"2026-01-01","effectiveTo":null,"description":"Overlapping slab"}
								"""))
				.andExpect(status().isConflict());

		mockMvc.perform(get("/api/v1/admin/tax-rules").header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk());

		mockMvc.perform(put("/api/v1/admin/tax-rules/{taxRuleId}", taxId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"minNightlyTariff":0.00,"maxNightlyTariff":7500.00,"gstPct":12.00,"effectiveFrom":"2026-01-01","effectiveTo":null,"description":"Updated Standard 12%"}
								"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.description").value("Updated Standard 12%"));

		MvcResult tax2Res = mockMvc.perform(post("/api/v1/admin/tax-rules")
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"minNightlyTariff":7500.01,"maxNightlyTariff":null,"gstPct":18.00,"effectiveFrom":"2026-01-01","effectiveTo":null,"description":"Luxury 18%"}
								"""))
				.andExpect(status().isCreated())
				.andReturn();
		UUID tax2Id = UUID.fromString(objectMapper.readTree(tax2Res.getResponse().getContentAsString()).get("id").stringValue());

		MvcResult overrideRes = mockMvc.perform(post("/api/v1/admin/units/{unitId}/pricing-overrides", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"startDate":"2028-11-10","endDate":"2028-11-15","nightlyPrice":8900.00,"minNights":1,"label":"Winter Peak"}
								"""))
				.andExpect(status().isCreated())
				.andReturn();
		String overrideId = objectMapper.readTree(overrideRes.getResponse().getContentAsString()).get("id").stringValue();
		mockMvc.perform(post("/api/v1/admin/units/{unitId}/pricing-overrides", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"startDate":"2028-11-12","endDate":"2028-11-16","nightlyPrice":9500.00,"minNights":1,"label":"Overlap Conflict"}
								"""))
				.andExpect(status().isConflict());
		mockMvc.perform(get("/api/v1/admin/units/{unitId}/pricing-overrides", roomUnitId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1));
		mockMvc.perform(delete("/api/v1/admin/pricing-overrides/{overrideId}", overrideId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isNoContent());

		// 6. Booking hold -> webhook -> AdminBookings list filter -> AdminFinance ledger & invoice PDF -> Owner PDF + IDOR -> KYC GET/bad-MIME/IDOR
		LocalDate checkIn = LocalDate.now().plusDays(15);
		LocalDate checkOut = checkIn.plusDays(2);
		MvcResult holdRes = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestABearer)
						.header("Idempotency-Key", UUID.randomUUID().toString())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"%s","checkOut":"%s","adults":2,"children":0,"pets":0,"mealPlanId":null,"couponCode":null,"guestState":"Uttarakhand"}
								""".formatted(roomUnitId, checkIn, checkOut)))
				.andExpect(status().isCreated())
				.andReturn();
		JsonNode holdJson = objectMapper.readTree(holdRes.getResponse().getContentAsString());
		String bookingCode = holdJson.get("bookingCode").stringValue();
		String orderId = holdJson.get("razorpayOrderId").stringValue();
		long amountPaise = holdJson.get("amountInPaise").longValue();

		String webhookPayload = """
				{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_matrix_%d","order_id":"%s","amount":%d,"currency":"INR"}}}}
				""".formatted(System.nanoTime(), orderId, amountPaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256Hex(webhookPayload, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(webhookPayload))
				.andExpect(status().isOk());

		mockMvc.perform(get("/api/v1/admin/bookings")
						.param("propertyId", propertyId.toString())
						.param("status", "CONFIRMED")
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.bookingCode=='%s')]".formatted(bookingCode)).isNotEmpty());

		String currentMonth = YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();
		mockMvc.perform(get("/api/v1/admin/finance/ledger")
						.param("month", currentMonth)
						.param("status", "PENDING")
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.bookingCode=='%s')]".formatted(bookingCode)).isNotEmpty());

		MvcResult invListRes = mockMvc.perform(get("/api/v1/admin/finance/invoices")
						.param("month", currentMonth)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.bookingCode=='%s')]".formatted(bookingCode)).isNotEmpty())
				.andReturn();
		JsonNode invoices = objectMapper.readTree(invListRes.getResponse().getContentAsString());
		String invoiceId = null;
		for (JsonNode inv : invoices) {
			if (bookingCode.equals(inv.get("bookingCode").stringValue())) {
				invoiceId = inv.get("id").stringValue();
				break;
			}
		}
		assertThat(invoiceId).isNotBlank();

		byte[] adminPdfBytes = mockMvc.perform(get("/api/v1/admin/finance/invoices/{invoiceId}/pdf", invoiceId)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isOk())
				.andExpect(content().contentType(MediaType.APPLICATION_PDF))
				.andReturn().getResponse().getContentAsByteArray();
		assertThat(new String(adminPdfBytes, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");

		byte[] ownerPdfBytes = mockMvc.perform(get("/api/v1/owner/payouts/export-pdf")
						.param("month", currentMonth)
						.header(HttpHeaders.AUTHORIZATION, ownerABearer))
				.andExpect(status().isOk())
				.andExpect(content().contentType(MediaType.APPLICATION_PDF))
				.andReturn().getResponse().getContentAsByteArray();
		assertThat(new String(ownerPdfBytes, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");

		// IDOR: Owner B cannot query Owner A's payouts PDF or calendar
		mockMvc.perform(get("/api/v1/owner/payouts/export-pdf")
						.param("ownerId", ownerA.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, ownerBBearer))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/owner/payouts/export-pdf")
						.header(HttpHeaders.AUTHORIZATION, guestABearer))
				.andExpect(status().isForbidden());

		// Guest KYC GET, valid upload, bad MIME 400, and Guest B IDOR 403
		mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", bookingCode)
						.file(new MockMultipartFile("file", "script.exe", "application/octet-stream", "bad".getBytes(StandardCharsets.UTF_8)))
						.param("guestName", "Guest A")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, guestABearer))
				.andExpect(status().isBadRequest());

		mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", bookingCode)
						.file(new MockMultipartFile("file", "aadhaar.png", "image/png", pngBytes))
						.param("guestName", "Guest A")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, guestABearer))
				.andExpect(status().isCreated());

		mockMvc.perform(get("/api/v1/bookings/{code}/kyc", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestABearer))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1));

		mockMvc.perform(get("/api/v1/bookings/{code}/kyc", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestBBearer))
				.andExpect(status().isForbidden());

		// Clean delete tax rule 2 (leave rest checked)
		mockMvc.perform(delete("/api/v1/admin/tax-rules/{taxRuleId}", tax2Id)
						.header(HttpHeaders.AUTHORIZATION, adminBearer))
				.andExpect(status().isNoContent());

		// 7. Hibernate SQL Statement Count Ceilings (W-15 No N+1 check)
		Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		stats.setStatisticsEnabled(true);

		stats.clear();
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Almora")
						.param("checkIn", checkIn.toString())
						.param("checkOut", checkOut.toString()))
				.andExpect(status().isOk());
		assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(12);

		stats.clear();
		mockMvc.perform(get("/api/v1/properties/binsar-pine-crest")
						.param("checkIn", checkIn.toString())
						.param("checkOut", checkOut.toString()))
				.andExpect(status().isOk());
		assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(12);

		stats.clear();
		mockMvc.perform(get("/api/v1/owner/payouts")
						.param("month", currentMonth)
						.header(HttpHeaders.AUTHORIZATION, ownerABearer))
				.andExpect(status().isOk());
		assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(12);

		String caretakerBearer = "Bearer " + jwtTokenProvider.generateAccessToken(caretaker);
		stats.clear();
		mockMvc.perform(get("/api/v1/ops/today")
						.param("date", checkIn.toString())
						.header(HttpHeaders.AUTHORIZATION, caretakerBearer))
				.andExpect(status().isOk());
		assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(12);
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
		return userRepository.save(u);
	}

	private static String hmacSha256Hex(String payload, String secret) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
	}
}
