package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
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
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.repository.PayoutLedgerRepository;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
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
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRefundRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.RedisLeafUnitLockService;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class WebhookEcoLedgerAndKycIT {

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
	private PayoutLedgerRepository payoutLedgerRepository;

	@Autowired
	private InvoiceRepository invoiceRepository;

	@Autowired
	private OutboxEventRepository outboxRepository;

	@Autowired
	private BookingRefundRepository refundRepository;

	@Autowired
	private RazorpayProperties razorpayProperties;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private ObjectMapper objectMapper;

	@Autowired
	private RedisLeafUnitLockService redisLockService;

	private TaxRuleEntity createdTaxRule;

	@AfterEach
	void cleanUpTaxRule() {
		if (createdTaxRule != null) {
			taxRuleRepository.delete(createdTaxRule);
			createdTaxRule = null;
		}
	}

	@Test
	void webhookSignatureTamperingReplayIdempotencyEcoLedgerPdfCancelAndPrivateKyc() throws Exception {
		String suffix = UUID.randomUUID().toString().substring(0, 6);
		UserEntity admin = createUser("Fin Admin", "+919400" + suffix.hashCode(), "fadmin-" + suffix + "@test.in", UserRole.ADMIN);
		UserEntity owner = createUser("Fin Owner", "+919410" + Math.abs(suffix.hashCode() % 900000), "fowner-" + suffix + "@test.in", UserRole.OWNER);
		UserEntity guest = createUser("Fin Guest", "+919420" + Math.abs(suffix.hashCode() % 900000), "fguest-" + suffix + "@test.in", UserRole.GUEST);
		UserEntity otherGuest = createUser("Other Guest", "+919430" + Math.abs(suffix.hashCode() % 900000), "other-" + suffix + "@test.in", UserRole.GUEST);

		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);
		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);
		String otherGuestToken = "Bearer " + jwtTokenProvider.generateAccessToken(otherGuest);

		ensureDefaultTaxRule();

		// Property with gst_registered = true (Section 52 0.5% TCS)
		PropertyEntity prop = new PropertyEntity();
		prop.setOwnerId(owner.getId());
		prop.setName("Coastal Ledger Villa " + suffix);
		prop.setSlug("coastal-ledger-" + suffix);
		prop.setCity("Alibaug");
		prop.setState("Maharashtra");
		prop.setAddress("Mandwa Jetty Rd");
		prop.setGstRegistered(true);
		prop.setGstin("27ABCDE1234F1Z5");
		prop.setCommissionPct(new BigDecimal("20.00"));
		prop.setSecurityDepositDefault(new BigDecimal("5000.00"));
		prop.setPublished(true);
		prop = propertyRepository.save(prop);

		UnitEntity entireVilla = new UnitEntity();
		entireVilla.setPropertyId(prop.getId());
		entireVilla.setName("Entire Villa");
		entireVilla.setUnitType(UnitType.ENTIRE_VILLA);
		entireVilla.setBaseGuests(4);
		entireVilla.setMaxGuests(6);
		entireVilla.setWeekdayPrice(new BigDecimal("10000.00"));
		entireVilla.setWeekendPrice(new BigDecimal("10000.00"));
		entireVilla = unitRepository.save(entireVilla);

		UnitEntity room1 = new UnitEntity();
		room1.setPropertyId(prop.getId());
		room1.setParentUnitId(entireVilla.getId());
		room1.setName("Room 1");
		room1.setUnitType(UnitType.ROOM);
		room1.setBaseGuests(2);
		room1.setMaxGuests(3);
		room1.setWeekdayPrice(new BigDecimal("5000.00"));
		room1.setWeekendPrice(new BigDecimal("5000.00"));
		room1 = unitRepository.save(room1);

		// Create DIRECT hold on Room 1 for 2 nights (10000 tariff + 12% GST 1200 + 5000 deposit = 16200)
		MvcResult holdRes = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.header("Idempotency-Key", "fin-hold-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2028-01-10","checkOut":"2028-01-12","adults":2,"children":0,"pets":0}
								""".formatted(room1.getId())))
				.andExpect(status().isCreated())
				.andReturn();

		JsonNode holdJson = objectMapper.readTree(holdRes.getResponse().getContentAsString());
		String bookingCode = holdJson.get("bookingCode").stringValue();
		String orderId = holdJson.get("razorpayOrderId").stringValue();
		long paise = holdJson.get("amountInPaise").asLong();

		BookingEntity heldBooking = bookingRepository.findByBookingCode(bookingCode).orElseThrow();
		String paymentId = "pay_test_" + suffix;
		String webhookBody = """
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
				""".formatted(paymentId, orderId, paise);

		String validSig = hmacSha256(webhookBody, razorpayProperties.getWebhookSecret());
		String tamperedSig = (validSig.charAt(0) == 'a' ? 'b' : 'a') + validSig.substring(1);

		// 1. Tampered signature -> 401 Unauthorized, zero DB mutations
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", tamperedSig)
						.contentType(MediaType.APPLICATION_JSON)
						.content(webhookBody))
				.andExpect(status().isUnauthorized());
		assertThat(bookingRepository.findByBookingCode(bookingCode).orElseThrow().getStatus())
				.isEqualTo(BookingStatus.PENDING);

		// 2. Replay valid webhook 3 times -> exactly 1 CONFIRMED booking, 1 block, 1 payout_ledger, 1 invoice, 1 outbox
		for (int i = 0; i < 3; i++) {
			mockMvc.perform(post("/api/v1/webhooks/razorpay")
							.header("X-Razorpay-Signature", validSig)
							.contentType(MediaType.APPLICATION_JSON)
							.content(webhookBody))
					.andExpect(status().isOk());
		}

		BookingEntity confirmed = bookingRepository.findByBookingCode(bookingCode).orElseThrow();
		assertThat(confirmed.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
		assertThat(blockRepository.findByBookingId(confirmed.getId())).hasSize(1);
		assertThat(invoiceRepository.findByBookingIdOrderByIssuedAtAsc(confirmed.getId())).hasSize(1);
		List<PayoutLedgerEntity> ledgerRows = payoutLedgerRepository.findByBookingIdOrderByCreatedAtAsc(confirmed.getId());
		assertThat(ledgerRows).hasSize(1);
		assertThat(ledgerRows.get(0).getEntryType()).isEqualTo(LedgerEntryType.BOOKING);
		// Section 52 0.5% TCS on 10000 = 50.00
		assertThat(ledgerRows.get(0).getTcsDeducted()).isEqualByComparingTo("50.00");

		long outboxCount = outboxRepository.findAll().stream()
				.filter(e -> e.getAggregateId().equals(confirmed.getId()) && "BOOKING_CONFIRMED".equals(e.getEventType()))
				.count();
		assertThat(outboxCount).isEqualTo(1L);

		// 3. Guest status polling + PDF invoice download + IDOR protection
		mockMvc.perform(get("/api/v1/bookings/{code}/status", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, otherGuestToken))
				.andExpect(status().isForbidden());

		mockMvc.perform(get("/api/v1/bookings/{code}/status", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CONFIRMED"))
				.andExpect(jsonPath("$.invoiceNumber").doesNotExist());

		// Section 52 B2B commission invoice must NOT be leaked to guests
		mockMvc.perform(get("/api/v1/bookings/{code}/invoice", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isNotFound());

		// 4. Private R2 KYC upload + IDOR check
		byte[] pngBytes = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0};
		MockMultipartFile kycFile = new MockMultipartFile("file", "aadhaar.png", "image/png", pngBytes);

		mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", bookingCode)
						.file(kycFile)
						.param("guestName", "Fin Guest")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, otherGuestToken))
				.andExpect(status().isForbidden());

		mockMvc.perform(multipart("/api/v1/bookings/{code}/kyc", bookingCode)
						.file(kycFile)
						.param("guestName", "Fin Guest")
						.param("idType", "AADHAAR")
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.idType").value("AADHAAR"));

		mockMvc.perform(get("/api/v1/bookings/{code}/kyc", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, otherGuestToken))
				.andExpect(status().isForbidden());

		mockMvc.perform(get("/api/v1/bookings/{code}/kyc", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].guestName").value("Fin Guest"));

		mockMvc.perform(get("/api/v1/bookings/{code}", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, otherGuestToken))
				.andExpect(status().isForbidden());

		mockMvc.perform(get("/api/v1/bookings/{code}", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bookingCode").value(bookingCode))
				.andExpect(jsonPath("$.propertyCity").value("Alibaug"))
				.andExpect(jsonPath("$.unitName").value("Room 1"))
				.andExpect(jsonPath("$.totalPayable").value(16200.00));

		// 5. Cancellation appends REFUND_ADJUSTMENT without modifying original BOOKING ledger row
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/cancel", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CANCELLED"))
				.andExpect(jsonPath("$.cancellationTier").value("FULL_GT_14D"));

		assertThat(blockRepository.findByBookingId(confirmed.getId())).isEmpty();
		assertThat(refundRepository.findByBookingId(confirmed.getId())).hasSize(1);
		List<PayoutLedgerEntity> postCancelRows = payoutLedgerRepository.findByBookingIdOrderByCreatedAtAsc(confirmed.getId());
		assertThat(postCancelRows).hasSize(2);
		assertThat(postCancelRows.get(0).getEntryType()).isEqualTo(LedgerEntryType.BOOKING);
		assertThat(postCancelRows.get(1).getEntryType()).isEqualTo(LedgerEntryType.REFUND_ADJUSTMENT);
		assertThat(postCancelRows.get(1).getNetOwnerPayout())
				.isEqualByComparingTo(postCancelRows.get(0).getNetOwnerPayout().negate());

		// ISS-006 regression: Section 52 cancellation issues a CREDIT_NOTE reversing B2B commission + GST
		List<InvoiceEntity> postCancelInvoices = invoiceRepository.findByBookingIdOrderByIssuedAtAsc(confirmed.getId());
		assertThat(postCancelInvoices).anyMatch(inv -> inv.getInvoiceType() == InvoiceType.CREDIT_NOTE
				&& inv.getTotalAmount().compareTo(BigDecimal.ZERO) < 0);

		// ISS-006 regression: Section 9(5) unregistered property issues BOTH GUEST_ACCOMMODATION and OWNER_COMMISSION_B2B
		PropertyEntity unregProp = new PropertyEntity();
		unregProp.setOwnerId(owner.getId());
		unregProp.setName("Heritage Homestay " + suffix);
		unregProp.setSlug("heritage-homestay-" + suffix);
		unregProp.setCity("Coorg");
		unregProp.setState("Karnataka");
		unregProp.setAddress("Coffee Estate Rd");
		unregProp.setGstRegistered(false);
		unregProp.setCommissionPct(new BigDecimal("15.00"));
		unregProp.setSecurityDepositDefault(new BigDecimal("3000.00"));
		unregProp.setPublished(true);
		unregProp = propertyRepository.save(unregProp);

		UnitEntity unregRoom = new UnitEntity();
		unregRoom.setPropertyId(unregProp.getId());
		unregRoom.setName("Estate Room");
		unregRoom.setUnitType(UnitType.ROOM);
		unregRoom.setBaseGuests(2);
		unregRoom.setMaxGuests(2);
		unregRoom.setWeekdayPrice(new BigDecimal("4000.00"));
		unregRoom.setWeekendPrice(new BigDecimal("4000.00"));
		unregRoom = unitRepository.save(unregRoom);

		MvcResult unregHoldRes = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.header("Idempotency-Key", "unreg-hold-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2028-02-10","checkOut":"2028-02-12","adults":2,"children":0,"pets":0}
								""".formatted(unregRoom.getId())))
				.andExpect(status().isCreated())
				.andReturn();
		JsonNode unregHoldJson = objectMapper.readTree(unregHoldRes.getResponse().getContentAsString());
		String unregCode = unregHoldJson.get("bookingCode").stringValue();
		String unregOrderId = unregHoldJson.get("razorpayOrderId").stringValue();
		long unregPaise = unregHoldJson.get("amountInPaise").asLong();

		// ISS-005 regression: reusing already-captured paymentId across orders must fail with 409 Conflict
		String duplicatePayBody = """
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
				""".formatted(paymentId, unregOrderId, unregPaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256(duplicatePayBody, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(duplicatePayBody))
				.andExpect(status().isConflict());

		// Valid payment on Section 9(5) booking emits GUEST_ACCOMMODATION + OWNER_COMMISSION_B2B
		String unregPayBody = """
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
				""".formatted("pay_unreg_" + suffix, unregOrderId, unregPaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256(unregPayBody, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(unregPayBody))
				.andExpect(status().isOk());

		BookingEntity unregConfirmed = bookingRepository.findByBookingCode(unregCode).orElseThrow();
		List<InvoiceEntity> unregInvoices = invoiceRepository.findByBookingIdOrderByIssuedAtAsc(unregConfirmed.getId());
		assertThat(unregInvoices).extracting(InvoiceEntity::getInvoiceType)
				.containsExactly(InvoiceType.GUEST_ACCOMMODATION, InvoiceType.OWNER_COMMISSION_B2B);

		MvcResult pdfAliasRes = mockMvc.perform(get("/api/v1/bookings/{code}/invoice/pdf", unregCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isOk())
				.andExpect(content().contentType(MediaType.APPLICATION_PDF))
				.andReturn();
		assertThat(new String(pdfAliasRes.getResponse().getContentAsByteArray(), 0, 4)).isEqualTo("%PDF");

		// ISS-005 regression: stale expired-yet-unswept PENDING hold cannot steal dates from a newer active PENDING hold
		MvcResult staleHoldRes = mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.header("Idempotency-Key", "stale-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2028-03-10","checkOut":"2028-03-12","adults":2,"children":0,"pets":0}
								""".formatted(unregRoom.getId())))
				.andExpect(status().isCreated())
				.andReturn();
		JsonNode staleJson = objectMapper.readTree(staleHoldRes.getResponse().getContentAsString());
		String staleCode = staleJson.get("bookingCode").stringValue();
		String staleOrderId = staleJson.get("razorpayOrderId").stringValue();
		long stalePaise = staleJson.get("amountInPaise").asLong();

		BookingEntity staleHold = bookingRepository.findByBookingCode(staleCode).orElseThrow();
		staleHold.setExpiresAt(Instant.now().minus(2, ChronoUnit.MINUTES));
		bookingRepository.saveAndFlush(staleHold);
		// Simulate Redis 10-min TTL expiring before the 2-min HoldExpirySweeper updates Postgres status
		redisLockService.forceReleaseKeys(
				List.of(unregRoom.getId()), LocalDate.of(2028, 3, 10), LocalDate.of(2028, 3, 12));

		// Guest 2 acquires valid active hold on same dates before sweeper runs
		mockMvc.perform(post("/api/v1/bookings/hold")
						.header(HttpHeaders.AUTHORIZATION, otherGuestToken)
						.header("Idempotency-Key", "fresh-" + UUID.randomUUID())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"unitId":"%s","checkIn":"2028-03-10","checkOut":"2028-03-12","adults":2,"children":0,"pets":0}
								""".formatted(unregRoom.getId())))
				.andExpect(status().isCreated());

		String staleWebhook = """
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
				""".formatted("pay_stale_" + suffix, staleOrderId, stalePaise);
		mockMvc.perform(post("/api/v1/webhooks/razorpay")
						.header("X-Razorpay-Signature", hmacSha256(staleWebhook, razorpayProperties.getWebhookSecret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(staleWebhook))
				.andExpect(status().isConflict());
		assertThat(bookingRepository.findByBookingCode(staleCode).orElseThrow().getStatus())
				.isEqualTo(BookingStatus.PENDING);
	}

	@Test
	void publicConfigAndAdminOfflinePaymentLifecycleWorksWithoutRazorpay() throws Exception {
		String suffix = UUID.randomUUID().toString().substring(0, 6);
		int digits = Math.floorMod(suffix.hashCode(), 900000) + 100000;
		ensureDefaultTaxRule();
		UserEntity guest = createUser("Guest Offline " + suffix, "+919844" + digits, null, UserRole.GUEST);
		UserEntity admin = createUser("Admin Offline " + suffix, "+919845" + digits,
				"admin-off-" + suffix + "@test.in", UserRole.ADMIN);

		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);
		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);

		mockMvc.perform(get("/api/v1/public/config"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.onlinePaymentsEnabled").value(true))
				.andExpect(jsonPath("$.conciergeWhatsappNumber").isNotEmpty());

		PropertyEntity prop = new PropertyEntity();
		prop.setOwnerId(admin.getId());
		prop.setName("Kumaon Pine " + suffix);
		prop.setSlug("kumaon-pine-" + suffix);
		prop.setCity("Almora");
		prop.setState("Uttarakhand");
		prop.setAddress("Binsar Road");
		prop.setGstRegistered(false);
		prop.setCommissionPct(new BigDecimal("20.00"));
		prop.setSecurityDepositDefault(new BigDecimal("4000.00"));
		prop.setPublished(true);
		prop = propertyRepository.save(prop);

		UnitEntity room = new UnitEntity();
		room.setPropertyId(prop.getId());
		room.setName("Pine Suite " + suffix);
		room.setUnitType(UnitType.ROOM);
		room.setBaseGuests(2);
		room.setMaxGuests(3);
		room.setWeekdayPrice(new BigDecimal("5000.00"));
		room.setWeekendPrice(new BigDecimal("5000.00"));
		room = unitRepository.save(room);

		String waHoldBody = """
				{
				  "unitId": "%s",
				  "guestPhone": "%s",
				  "guestName": "Offline Priya",
				  "checkIn": "2028-09-10",
				  "checkOut": "2028-09-12",
				  "adults": 2,
				  "children": 0,
				  "pets": 0,
				  "guestState": "Uttarakhand",
				  "holdTtlMinutes": 180
				}
				""".formatted(room.getId(), guest.getPhone());

		MvcResult holdRes = mockMvc.perform(post("/api/v1/admin/bookings/manual")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(waHoldBody))
				.andExpect(status().isCreated())
				.andReturn();
		String bookingCode = objectMapper.readTree(holdRes.getResponse().getContentAsString())
				.get("bookingCode").stringValue();

		// Guest cannot call admin confirm-offline -> 403
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/confirm-offline", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"paymentReference\":\"UPI-FORBIDDEN-01\"}"))
				.andExpect(status().isForbidden());

		// Admin confirms offline payment -> CONFIRMED, blocks written, invoice + ledger + outbox created
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/confirm-offline", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"paymentReference\":\"UPI-UTR-" + suffix + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CONFIRMED"))
				.andExpect(jsonPath("$.invoiceNumber").isNotEmpty());

		BookingEntity confirmed = bookingRepository.findByBookingCode(bookingCode).orElseThrow();
		assertThat(confirmed.getRazorpayPaymentId()).isNull();
		assertThat(confirmed.getOfflinePaymentReference()).isEqualTo("UPI-UTR-" + suffix);
		assertThat(blockRepository.findByBookingId(confirmed.getId())).hasSize(1);
		assertThat(payoutLedgerRepository.findByBookingIdOrderByCreatedAtAsc(confirmed.getId())).hasSize(1);

		// Cancel confirmed offline booking skips Razorpay API cleanly while freeing room & appending REFUND_ADJUSTMENT
		mockMvc.perform(post("/api/v1/admin/bookings/{code}/cancel", bookingCode)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CANCELLED"))
				.andExpect(jsonPath("$.razorpayRefundId").doesNotExist());
		assertThat(blockRepository.findByBookingId(confirmed.getId())).isEmpty();
		assertThat(payoutLedgerRepository.findByBookingIdOrderByCreatedAtAsc(confirmed.getId())).hasSize(2);
	}

	private void ensureDefaultTaxRule() {
		if (taxRuleRepository.count() == 0) {
			TaxRuleEntity slab = new TaxRuleEntity();
			slab.setMinNightlyTariff(BigDecimal.ZERO);
			slab.setGstPct(new BigDecimal("12.00"));
			slab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
			slab.setDescription("IT Slab");
			createdTaxRule = taxRuleRepository.save(slab);
		}
	}

	private static String hmacSha256(String body, String secret) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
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
}
