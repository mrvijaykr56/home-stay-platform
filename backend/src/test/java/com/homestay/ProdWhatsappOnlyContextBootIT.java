package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

/**
 * Verifies Spring Boot 'prod' profile boots and runs end-to-end in WhatsApp-Only Phase 1 mode
 * (APP_PAYMENTS_ONLINE_ENABLED=false) without Razorpay credentials or external OTP API tokens.
 */
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("prod")
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
		"POSTGRES_USER=homestay_prod_wa_test",
		"POSTGRES_PASSWORD=prod_wa_test_password_value",
		"JWT_SECRET=prod-cutover-jwt-signing-secret-with-64-bytes-entropy-11223344",
		"AUTH_COOKIE_SECURE=true",
		"CORS_ALLOWED_ORIGINS=https://havenandhearth.in",
		"R2_ENDPOINT=https://acct123.r2.cloudflarestorage.com",
		"R2_ACCESS_KEY_ID=r2-access-prod",
		"R2_SECRET_ACCESS_KEY=r2-secret-prod",
		"R2_PUBLIC_MEDIA_CDN_BASE_URL=https://cdn.havenandhearth.in",
		"APP_PAYMENTS_ONLINE_ENABLED=false",
		"WHATSAPP_CONCIERGE_NUMBER=+91 98111-22334",
		"PROD_REQUIRE_LIVE_INTEGRATIONS=true"
})
class ProdWhatsappOnlyContextBootIT {

	@Autowired
	private MockMvc mockMvc;

	@MockitoBean
	private ObjectStorageAdapter objectStorageAdapter;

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
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private ObjectMapper objectMapper;

	private TaxRuleEntity createdTaxRule;

	@AfterEach
	void cleanupTaxRule() {
		if (createdTaxRule != null) {
			taxRuleRepository.delete(createdTaxRule);
			createdTaxRule = null;
		}
	}

	@Test
	void prodWhatsappOnlyModeBootsCleanlyAndRunsAdminOfflineConfirmationWithoutRazorpay() throws Exception {
		Map<String, byte[]> privateObjects = new ConcurrentHashMap<>();
		when(objectStorageAdapter.uploadInvoice(anyString(), any(byte[].class), anyString()))
				.thenAnswer(inv -> {
					String key = inv.getArgument(0);
					privateObjects.put(key, inv.getArgument(1));
					return key;
				});
		when(objectStorageAdapter.readPrivateObject(anyString()))
				.thenAnswer(inv -> privateObjects.getOrDefault(inv.getArgument(0), new byte[0]));

		mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
		mockMvc.perform(get("/actuator/health/liveness")).andExpect(status().isOk());

		mockMvc.perform(get("/api/v1/public/config"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.onlinePaymentsEnabled").value(false))
				.andExpect(jsonPath("$.conciergeWhatsappNumber").value("919811122334"));

		// Dev endpoints are not active in prod
		mockMvc.perform(get("/api/v1/dev/storage/private").param("key", "k").param("expires", "9999999999").param("sig", "s"))
				.andExpect(status().isNotFound());

		if (taxRuleRepository.count() == 0) {
			TaxRuleEntity slab = new TaxRuleEntity();
			slab.setMinNightlyTariff(BigDecimal.ZERO);
			slab.setGstPct(new BigDecimal("12.00"));
			slab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
			slab.setDescription("Prod WA Release Slab");
			createdTaxRule = taxRuleRepository.save(slab);
		}

		String suffix = UUID.randomUUID().toString().substring(0, 6);
		int digits = Math.floorMod(suffix.hashCode(), 900000) + 100000;

		UserEntity guest = new UserEntity();
		guest.setFullName("Prod Guest " + suffix);
		guest.setPhone("+919855" + digits);
		guest.setRole(UserRole.GUEST);
		guest.setActive(true);
		guest = userRepository.save(guest);

		UserEntity admin = new UserEntity();
		admin.setFullName("Prod Admin " + suffix);
		admin.setPhone("+919856" + digits);
		admin.setEmail("prod-admin-" + suffix + "@havenandhearth.in");
		admin.setRole(UserRole.ADMIN);
		admin.setActive(true);
		admin = userRepository.save(admin);

		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);
		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);

		PropertyEntity prop = new PropertyEntity();
		prop.setOwnerId(admin.getId());
		prop.setName("Prod Cedar Villa " + suffix);
		prop.setSlug("prod-cedar-" + suffix);
		prop.setCity("Mukteshwar");
		prop.setState("Uttarakhand");
		prop.setAddress("Sitla Ridge");
		prop.setGstRegistered(false);
		prop.setCommissionPct(new BigDecimal("20.00"));
		prop.setSecurityDepositDefault(new BigDecimal("5000.00"));
		prop.setPublished(true);
		prop = propertyRepository.save(prop);

		UnitEntity room = new UnitEntity();
		room.setPropertyId(prop.getId());
		room.setName("Cedar Suite");
		room.setUnitType(UnitType.ROOM);
		room.setBaseGuests(2);
		room.setMaxGuests(4);
		room.setWeekdayPrice(new BigDecimal("6000.00"));
		room.setWeekendPrice(new BigDecimal("7000.00"));
		room = unitRepository.save(room);

		// Direct online checkout hold is rejected cleanly in WhatsApp-only mode
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.header("Idempotency-Key", "prod-dir-" + suffix)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2028-11-10","checkOut":"2028-11-12","adults":2,"children":0,"pets":0}
								""".formatted(room.getId())))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("ONLINE_PAYMENTS_DISABLED"));

		// Admin creates manual WhatsApp hold without Razorpay payment link
		MvcResult waHoldRes = mockMvc.perform(post("/api/v1/admin/bookings/manual")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "unitId": "%s",
								  "guestPhone": "%s",
								  "guestName": "Prod Concierge Guest",
								  "checkIn": "2028-11-10",
								  "checkOut": "2028-11-12",
								  "adults": 2,
								  "children": 0,
								  "pets": 0,
								  "guestState": "Uttarakhand",
								  "holdTtlMinutes": 180
								}
								""".formatted(room.getId(), guest.getPhone())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.razorpayOrderId").doesNotExist())
				.andExpect(jsonPath("$.paymentLinkUrl").doesNotExist())
				.andReturn();

		String bookingCode = objectMapper.readTree(waHoldRes.getResponse().getContentAsString())
				.get("bookingCode").stringValue();

		// Admin confirms offline UTR payment -> CONFIRMED + Invoice + Room Block
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/confirm-offline", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"paymentReference\":\"UPI-PROD-RELEASE-001\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CONFIRMED"))
				.andExpect(jsonPath("$.invoiceNumber").isNotEmpty());

		BookingEntity confirmed = bookingRepository.findByBookingCode(bookingCode).orElseThrow();
		assertThat(confirmed.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
		assertThat(confirmed.getOfflinePaymentReference()).isEqualTo("UPI-PROD-RELEASE-001");
		assertThat(blockRepository.findByBookingId(confirmed.getId())).hasSize(1);

		// Guest invoice PDF downloads valid %PDF bytes
		byte[] pdfBytes = mockMvc.perform(get("/api/v1/bookings/{code}/invoice/pdf", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isOk())
				.andReturn()
				.getResponse()
				.getContentAsByteArray();
		assertThat(new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

		// Cancel cleans up room blocks without invoking Razorpay
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/cancel", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CANCELLED"));
		assertThat(blockRepository.findByBookingId(confirmed.getId())).isEmpty();
	}
}
