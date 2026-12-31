package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.service.BookingCancellationService;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.booking.service.OwnerPortalService;
import com.homestay.booking.service.PaymentGatewayAdapter;
import com.homestay.booking.service.RazorpayPaymentGatewayAdapter;
import com.homestay.booking.service.RedisLeafUnitLockService;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.catalog.service.AdminCouponService;
import com.homestay.catalog.service.AdminMediaService;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.service.PropertySearchService;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.dto.CouponUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.AuthService;
import com.homestay.common.auth.OtpDeliveryAdapter;
import com.homestay.common.auth.OtpRateLimiter;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BookingProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.config.OutboxProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.RateLimitExceededException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.exception.GlobalExceptionHandler;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.common.storage.CloudflareR2StorageAdapter;
import com.homestay.common.storage.LocalStubStorageAdapter;
import com.homestay.finance.controller.AdminFinanceController;
import com.homestay.finance.service.AdminFinanceService;
import com.homestay.finance.service.EcoFinanceCalculator;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.service.InvoicePdfGenerator;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.controller.OwnerPayoutController;
import com.homestay.finance.service.OwnerPayoutService;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.repository.PayoutLedgerRepository;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.notification.service.NotificationConsumer;
import com.homestay.notification.service.NotificationDeliveryService;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.entity.ProcessedOutboxEventEntity;
import com.homestay.notification.repository.ProcessedOutboxEventRepository;
import com.homestay.ops.entity.BookingInspectionPhotoEntity;
import com.homestay.ops.repository.BookingInspectionPhotoRepository;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.entity.GuestKycEntity;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.service.GuestKycService;
import com.homestay.ops.controller.OpsController;
import com.homestay.ops.service.OpsService;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.ops.dto.OpsCheckoutRequest;
import com.homestay.pricing.service.PricingService;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.dto.BookingQuoteRequest;
import com.sun.net.httpserver.HttpServer;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.MethodParameter;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import tools.jackson.databind.ObjectMapper;

class AuditRemediationRegressionTest {

	@TempDir
	Path tempDir;

	@Test
	void iss014_loginRateLimitAndVerifyOtpGuards() {
		UserRepository userRepo = mock(UserRepository.class);
		StringRedisTemplate redis = mock(StringRedisTemplate.class);
		@SuppressWarnings("unchecked")
		ValueOperations<String, String> ops = mock(ValueOperations.class);
		when(redis.opsForValue()).thenReturn(ops);
		AuthService svc = new AuthService(
				userRepo, redis, mock(OtpRateLimiter.class), mock(OtpDeliveryAdapter.class),
				mock(JwtTokenProvider.class), mock(PasswordEncoder.class), new OtpProperties(), new AuthProperties());

		assertThatThrownBy(() -> svc.verifyOtp("+919876543210", "   "))
				.isInstanceOf(UnauthorizedException.class);
		assertThatThrownBy(() -> svc.loginWithPassword(" ", "secret"))
				.isInstanceOf(UnauthorizedException.class);

		when(ops.get(anyString())).thenReturn("10");
		assertThatThrownBy(() -> svc.loginWithPassword("admin@homestay.local", "wrong"))
				.isInstanceOf(RateLimitExceededException.class);
	}

	@Test
	void iss015_globalExceptionHandlerAndStorageGuards() throws Exception {
		GlobalExceptionHandler handler = new GlobalExceptionHandler();
		HttpServletRequest req = mock(HttpServletRequest.class);
		when(req.getRequestURI()).thenReturn("/api/v1/test");

		assertThat(handler.handleUploadTooLarge(new MaxUploadSizeExceededException(1000L), req).getStatusCode())
				.isEqualTo(HttpStatus.CONTENT_TOO_LARGE);
		assertThat(handler.handleMethodNotAllowed(new HttpRequestMethodNotSupportedException("PATCH"), req).getStatusCode())
				.isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
		assertThat(handler.handleMediaType(new HttpMediaTypeNotSupportedException("text/plain"), req).getStatusCode())
				.isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
		assertThat(handler.handleNotFound(new NoResourceFoundException(HttpMethod.GET, "/missing", "/missing"), req)
				.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(handler.handleUnexpected(new RuntimeException("boom"), req).getStatusCode())
				.isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
		MethodParameter mp = new MethodParameter(AuthService.class.getDeclaredMethod("logout", String.class), 0);
		assertThat(handler.handleMalformedRequest(new MissingRequestHeaderException("Idempotency-Key", mp), req)
				.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

		StorageProperties sp = new StorageProperties();
		sp.setLocalRootDir(tempDir.toString());
		LocalStubStorageAdapter local = new LocalStubStorageAdapter(sp);
		local.uploadPrivateKyc("kyc/a.png", new byte[]{1, 2}, "image/png");
		assertThat(local.generatePrivateKycPresignedUrl("kyc/a.png", Duration.ofMinutes(5))).contains("expiresIn=300");
		assertThatThrownBy(() -> local.generatePrivateKycPresignedUrl("kyc/a.png", Duration.ofMinutes(6)))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> local.generatePrivateKycPresignedUrl("../etc/passwd", Duration.ofMinutes(5)))
				.isInstanceOf(BadRequestException.class);
		local.deletePrivateObject("kyc/a.png");

		sp.setR2Endpoint("https://r2.example.com");
		sp.setR2AccessKeyId("key");
		sp.setR2SecretAccessKey("sec");
		CloudflareR2StorageAdapter r2 = new CloudflareR2StorageAdapter(sp);
		S3Client s3 = mock(S3Client.class);
		S3Presigner presigner = mock(S3Presigner.class);
		ReflectionTestUtils.setField(r2, "s3Client", s3);
		ReflectionTestUtils.setField(r2, "s3Presigner", presigner);
		r2.deletePrivateObject("kyc/a.png");
		assertThatThrownBy(() -> r2.generatePrivateKycPresignedUrl("kyc/a.png", Duration.ZERO))
				.isInstanceOf(BadRequestException.class);
		r2.close();
		verify(s3).close();
		verify(presigner).close();
	}

	@Test
	void iss012_016_razorpayStubGuardAndHoldValidation() {
		RazorpayProperties props = new RazorpayProperties();
		props.setAllowStub(false);
		RazorpayPaymentGatewayAdapter adapter = new RazorpayPaymentGatewayAdapter(props, new ObjectMapper());
		BookingEntity b = new BookingEntity();
		b.setBookingCode("HS-STUB1");
		b.setTotalPayable(new BigDecimal("1000.00"));
		assertThatThrownBy(() -> adapter.createOrder(b)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> adapter.createPaymentLinkDetails(b, 60)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> adapter.refundPayment("pay_1", new BigDecimal("100.00"), "k1"))
				.isInstanceOf(IllegalStateException.class);

		BookingHoldService holdSvc = new BookingHoldService(
				mock(BookingRepository.class), mock(AvailabilityBlockRepository.class),
				mock(UnitRepository.class), mock(PropertyRepository.class), mock(CouponRepository.class),
				mock(PricingService.class), mock(LeafUnitResolver.class), mock(RedisLeafUnitLockService.class),
				adapter, new BookingProperties(), new TransactionTemplate(mock(PlatformTransactionManager.class)));
		BookingHoldRequest pastReq = new BookingHoldRequest(
				UUID.randomUUID(), LocalDate.now().minusDays(2), LocalDate.now().plusDays(1),
				2, 0, 0, null, null, null, null, null);
		assertThatThrownBy(() -> holdSvc.createDirectHold(pastReq, "x".repeat(81), UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> holdSvc.createDirectHold(pastReq, "valid-key", UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void iss018_ownerPayoutPdfAndAdminInvoicePdfDownload() {
		PayoutLedgerRepository ledgerRepo = mock(PayoutLedgerRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		OwnerPayoutService payoutSvc = new OwnerPayoutService(ledgerRepo, bookingRepo, propRepo, userRepo);
		OwnerPayoutController payoutCtrl = new OwnerPayoutController(payoutSvc);

		UUID ownerId = UUID.randomUUID();
		UUID bookingId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		AuthenticatedUser owner = new AuthenticatedUser(ownerId, UserRole.OWNER, "+919800000001", "o@t.in");

		PayoutLedgerEntity row = new PayoutLedgerEntity();
		ReflectionTestUtils.setField(row, "id", UUID.randomUUID());
		row.setBookingId(bookingId);
		row.setOwnerId(ownerId);
		row.setEntryType(LedgerEntryType.BOOKING);
		row.setGrossTariff(new BigDecimal("10000.00"));
		row.setMealRevenue(BigDecimal.ZERO);
		row.setPlatformCommission(new BigDecimal("1800.00"));
		row.setGstOnCommission(new BigDecimal("324.00"));
		row.setTcsDeducted(new BigDecimal("50.00"));
		row.setNetOwnerPayout(new BigDecimal("7826.00"));
		row.setSettlementStatus(SettlementStatus.PENDING);
		ReflectionTestUtils.setField(row, "createdAt", Instant.now());

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setBookingCode("HS-PDF1");
		booking.setPropertyId(propId);
		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Deodar Crest");

		when(ledgerRepo.findByOwnerIdOrderByCreatedAtDesc(ownerId)).thenReturn(List.of(row));
		when(bookingRepo.findAllById(List.of(bookingId))).thenReturn(List.of(booking));
		when(propRepo.findAllById(List.of(propId))).thenReturn(List.of(prop));
		when(userRepo.findAllById(List.of(ownerId))).thenReturn(List.of());

		byte[] pdf = payoutCtrl.exportPdf(ownerId, null, owner).getBody();
		assertThat(new String(pdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

		InvoiceRepository invRepo = mock(InvoiceRepository.class);
		LocalStubStorageAdapter storage = mock(LocalStubStorageAdapter.class);
		AdminFinanceService adminFinSvc = new AdminFinanceService(
				ledgerRepo, invRepo, bookingRepo, propRepo, userRepo, payoutSvc, storage, new AdminAuditLogger());
		AdminFinanceController adminFinCtrl = new AdminFinanceController(adminFinSvc);

		UUID invId = UUID.randomUUID();
		InvoiceEntity inv = new InvoiceEntity();
		inv.setPdfR2Key("invoices/2026-27/INV.pdf");
		when(invRepo.findById(invId)).thenReturn(Optional.of(inv));
		when(storage.readPrivateObject("invoices/2026-27/INV.pdf")).thenReturn("%PDF-1.4".getBytes(StandardCharsets.US_ASCII));
		assertThat(adminFinCtrl.downloadInvoicePdf(invId).getBody()).startsWith("%PDF".getBytes(StandardCharsets.US_ASCII));
	}

	@Test
	void iss020_frroPassportInspectionPhotoSignedUrlAndWhatsappHttpDispatch() throws Exception {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		GuestKycRepository kycRepo = mock(GuestKycRepository.class);
		LocalStubStorageAdapter storage = mock(LocalStubStorageAdapter.class);
		GuestKycService kycSvc = new GuestKycService(bookingRepo, kycRepo, storage);

		BookingEntity booking = new BookingEntity();
		UUID bookingId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setBookingCode("HS-FRRO1");
		booking.setPropertyId(propId);
		booking.setStatus(BookingStatus.CHECKED_IN);
		when(bookingRepo.findByBookingCode("HS-FRRO1")).thenReturn(Optional.of(booking));

		MockMultipartFile jpg = new MockMultipartFile("file", "id.jpg", "image/jpeg",
				new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00});
		assertThatThrownBy(() -> kycSvc.uploadKycForAssignedStaff(booking, "John Doe", GuestIdType.AADHAAR, true, jpg))
				.isInstanceOf(BadRequestException.class);

		BookingInspectionPhotoRepository photoRepo = mock(BookingInspectionPhotoRepository.class);
		OpsService opsSvc = new OpsService(
				mock(PropertyCaretakerRepository.class), mock(PropertyRepository.class),
				mock(UnitRepository.class), mock(MealPlanRepository.class),
				bookingRepo, kycRepo, photoRepo, kycSvc, mock(UserRepository.class),
				storage, mock(OutboxEventRepository.class), new AdminAuditLogger());
		OpsController opsCtrl = new OpsController(opsSvc);

		UUID photoId = UUID.randomUUID();
		BookingInspectionPhotoEntity photo = new BookingInspectionPhotoEntity();
		ReflectionTestUtils.setField(photo, "id", photoId);
		photo.setBookingId(bookingId);
		photo.setObjectKey("inspections/1/p.jpg");
		photo.setNotes("Checked");
		photo.setUploadedBy(UUID.randomUUID());
		assertThat(photo.getNotes()).isEqualTo("Checked");
		when(photoRepo.findById(photoId)).thenReturn(Optional.of(photo));
		when(bookingRepo.findById(bookingId)).thenReturn(Optional.of(booking));
		when(storage.generatePrivateKycPresignedUrl("inspections/1/p.jpg", Duration.ofMinutes(5)))
				.thenReturn("https://signed.example/p.jpg");

		AuthenticatedUser admin = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@t.in");
		assertThat(opsCtrl.getInspectionPhotoSignedUrl(photoId, admin).getBody().url())
				.isEqualTo("https://signed.example/p.jpg");

		when(bookingRepo.findByBookingCodeForUpdate("HS-FRRO1")).thenReturn(Optional.of(booking));
		OpsCheckoutRequest missingNotes = new OpsCheckoutRequest(true, true, true, 5, true, "  ");
		assertThatThrownBy(() -> opsSvc.markCheckedOut("HS-FRRO1", missingNotes, admin))
				.isInstanceOf(BadRequestException.class);

		// Real local HTTP server verifying WhatsApp Cloud API payload ("to", "type": "text")
		HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
		final StringBuilder received = new StringBuilder();
		server.createContext("/messages", ex -> {
			received.append(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
			ex.sendResponseHeaders(200, 0);
			ex.close();
		});
		server.start();
		try {
			NotificationProperties np = new NotificationProperties();
			np.setWhatsappApiUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/messages");
			np.setWhatsappApiToken("test-token");
			NotificationDeliveryService delivery = new NotificationDeliveryService(np);
			delivery.sendWhatsApp("BOOKING_CONFIRMED", Map.of(
					"bookingCode", "HS-FRRO1",
					"guestPhone", "+919876543210",
					"propertyName", "Deodar Crest"));
			assertThat(received.toString()).contains("\"messaging_product\":\"whatsapp\"")
					.contains("\"to\":\"+919876543210\"")
					.contains("\"type\":\"text\"");
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void iss012_017_019_020_webhookPaymentLinkOutboxDedupeSearchAndEntityCoverage() {
		// 1. BookingConfirmationService: payment_link.paid on EXPIRED booking when dates are free + currency guard
		PaymentGatewayAdapter gw = mock(PaymentGatewayAdapter.class);
		when(gw.verifyWebhookSignature(anyString(), anyString())).thenReturn(true);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		AvailabilityBlockRepository blockRepo = mock(AvailabilityBlockRepository.class);
		LeafUnitResolver resolver = new LeafUnitResolver(unitRepo);
		RedisLeafUnitLockService lockSvc = mock(RedisLeafUnitLockService.class);
		FinanceLedgerService finSvc = mock(FinanceLedgerService.class);
		OutboxEventRepository outboxRepo = mock(OutboxEventRepository.class);
		TransactionTemplate tx = new TransactionTemplate(mock(PlatformTransactionManager.class));

		BookingConfirmationService confirmSvc = new BookingConfirmationService(
				gw, new ObjectMapper(), bookingRepo, unitRepo, propRepo, couponRepo,
				blockRepo, resolver, lockSvc, finSvc, outboxRepo, tx);

		assertThatThrownBy(() -> confirmSvc.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"p1\",\"order_id\":\"o1\",\"amount\":1000,\"currency\":\"USD\"}}}}",
				"sig"))
				.isInstanceOf(BadRequestException.class);

		UUID bookingId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		BookingEntity expBooking = new BookingEntity();
		ReflectionTestUtils.setField(expBooking, "id", bookingId);
		expBooking.setBookingCode("HS-PL1");
		expBooking.setPropertyId(propId);
		expBooking.setUnitId(unitId);
		expBooking.setGuestId(UUID.randomUUID());
		expBooking.setCheckIn(LocalDate.of(2027, 8, 10));
		expBooking.setCheckOut(LocalDate.of(2027, 8, 12));
		expBooking.setTotalPayable(new BigDecimal("100.00"));
		expBooking.setStatus(BookingStatus.EXPIRED);
		expBooking.setExpiresAt(Instant.now().minusSeconds(60));
		expBooking.setVegAdults(1);
		expBooking.setNonVegAdults(1);
		expBooking.setJainAdults(1);
		expBooking.setGuestState("Delhi");
		expBooking.setRazorpayPaymentLinkId("plink_1");
		expBooking.setVersion(1L);
		expBooking.setCheckoutLinenCount(4);
		expBooking.setCheckoutDamageReported(false);
		expBooking.setCheckoutDamageNotes("None");
		expBooking.setCheckedOutAt(Instant.now());
		assertThat(expBooking.getVegAdults() + expBooking.getNonVegAdults() + expBooking.getJainAdults()).isEqualTo(3);
		assertThat(expBooking.getGuestState()).isEqualTo("Delhi");
		assertThat(expBooking.getVersion()).isEqualTo(1L);
		assertThat(expBooking.getCheckoutLinenCount()).isEqualTo(4);
		assertThat(expBooking.isCheckoutDamageReported()).isFalse();
		assertThat(expBooking.getCheckoutDamageNotes()).isEqualTo("None");
		assertThat(expBooking.getCheckedOutAt()).isNotNull();

		UnitEntity room = new UnitEntity();
		ReflectionTestUtils.setField(room, "id", unitId);
		room.setUnitType(UnitType.ROOM);
		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Nanda Skyglass");
		InvoiceEntity inv = new InvoiceEntity();
		inv.setInvoiceType(InvoiceType.GUEST_ACCOMMODATION);
		inv.setInvoiceNumber("INV/26-27/00001");

		when(bookingRepo.findByRazorpayPaymentLinkIdForUpdate("plink_1")).thenReturn(Optional.of(expBooking));
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(room));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(finSvc.recordConfirmedBookingFinance(expBooking, prop)).thenReturn(inv);

		confirmSvc.processRazorpayWebhook(
				"{\"event\":\"payment_link.paid\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_pl1\",\"amount\":10000,\"currency\":\"INR\"}},\"payment_link\":{\"entity\":{\"id\":\"plink_1\"}}}}",
				"sig");
		assertThat(expBooking.getStatus()).isEqualTo(BookingStatus.CONFIRMED);

		// 2. NotificationConsumer deduplication + ProcessedOutboxEventEntity
		NotificationDeliveryService delivery = new NotificationDeliveryService(new NotificationProperties());
		ProcessedOutboxEventRepository procRepo = mock(ProcessedOutboxEventRepository.class);
		NotificationConsumer consumer = new NotificationConsumer(new ObjectMapper(), delivery, procRepo);
		UUID outboxId = UUID.randomUUID();
		when(procRepo.existsById(outboxId)).thenReturn(false).thenReturn(true);
		String evtJson = "{\"outboxId\":\"" + outboxId + "\",\"eventType\":\"CHECKIN_COMPLETED\",\"payload\":{\"bookingCode\":\"HS-PL1\"}}";
		consumer.onWhatsAppEvent(evtJson);
		consumer.onWhatsAppEvent(evtJson);
		assertThat(delivery.getRecentDeliveries()).hasSize(1);
		assertThatThrownBy(() -> consumer.onWhatsAppEvent("  ")).isInstanceOf(IllegalArgumentException.class);
		ProcessedOutboxEventEntity pe = new ProcessedOutboxEventEntity();
		pe.setOutboxId(outboxId);
		pe.setEventType("CHECKIN_COMPLETED");
		pe.setProcessedAt(Instant.now());
		assertThat(pe.getOutboxId()).isEqualTo(outboxId);
		assertThat(pe.getEventType()).isEqualTo("CHECKIN_COMPLETED");
		assertThat(pe.getProcessedAt()).isNotNull();

		// 3. GuestKycEntity + BookingInspectionPhotoEntity getters/setters
		GuestKycEntity kyc = new GuestKycEntity();
		kyc.setVisaNumber("V123");
		kyc.setVisaDocumentR2Key("kyc/v.pdf");
		assertThat(kyc.getVisaNumber()).isEqualTo("V123");
		assertThat(kyc.getVisaDocumentR2Key()).isEqualTo("kyc/v.pdf");
		BookingInspectionPhotoEntity bp = new BookingInspectionPhotoEntity();
		bp.setId(UUID.randomUUID());
		bp.setBookingId(bookingId);
		bp.setObjectKey("k");
		bp.setUploadedBy(UUID.randomUUID());
		bp.setCreatedAt(Instant.now());
		assertThat(bp.getId()).isNotNull();
		assertThat(bp.getBookingId()).isEqualTo(bookingId);
		assertThat(bp.getObjectKey()).isEqualTo("k");
		assertThat(bp.getUploadedBy()).isNotNull();
		assertThat(bp.getCreatedAt()).isNotNull();

		// 4. PropertySearchService past checkIn, >365 nights, pets/lawn/wifi filters
		PropertySearchService searchSvc = new PropertySearchService(
				propRepo, unitRepo, mock(PropertyMediaRepository.class), mock(MealPlanRepository.class),
				mock(com.homestay.pricing.repository.PricingOverrideRepository.class),
				mock(AvailabilityBlockRepository.class) != null ? mock(com.homestay.booking.repository.LeafUnitAvailabilityRepository.class) : null,
				mock(PricingService.class));
		assertThatThrownBy(() -> searchSvc.search(null, LocalDate.now().minusDays(1), LocalDate.now().plusDays(1),
				2, 0, null, null, null, null, null, Pageable.ofSize(10)))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> searchSvc.search(null, LocalDate.now().plusDays(1), LocalDate.now().plusDays(400),
				2, 0, null, null, null, null, null, Pageable.ofSize(10)))
				.isInstanceOf(BadRequestException.class);
		when(propRepo.findByPublishedTrue(Pageable.unpaged())).thenReturn(new PageImpl<>(List.of()));
		assertThat(searchSvc.search("nainital", null, null, 2, 0, 1, null, null, true, true,
				null, null, null, Pageable.ofSize(10)).getContent()).isEmpty();

		// 5. AdminCouponService FLAT maxDiscount & usageLimit < usedCount + OwnerPortalService past block
		AdminCouponService couponSvc = new AdminCouponService(couponRepo, new AdminAuditLogger());
		CouponUpsertRequest flatWithMax = new CouponUpsertRequest(
				"FLAT100", DiscountType.FLAT, new BigDecimal("100"), new BigDecimal("50"),
				BigDecimal.ZERO, Instant.now(), Instant.now().plusSeconds(3600), 10);
		assertThatThrownBy(() -> couponSvc.create(flatWithMax, UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		CouponEntity existingCoupon = new CouponEntity();
		existingCoupon.setUsedCount(5);
		when(couponRepo.findById(any())).thenReturn(Optional.of(existingCoupon));
		CouponUpsertRequest lowerLimit = new CouponUpsertRequest(
				"PCT10", DiscountType.PERCENTAGE, new BigDecimal("10"), null,
				BigDecimal.ZERO, Instant.now(), Instant.now().plusSeconds(3600), 2);
		assertThatThrownBy(() -> couponSvc.update(UUID.randomUUID(), lowerLimit, UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		OwnerPortalService ownerSvc = new OwnerPortalService(
				propRepo, unitRepo, bookingRepo, blockRepo, mock(PayoutLedgerRepository.class),
				mock(UserRepository.class), resolver, new AdminAuditLogger());
		AuthenticatedUser ownerUser = new AuthenticatedUser(UUID.randomUUID(), UserRole.OWNER, "+919800000001", "o@t.in");
		assertThatThrownBy(() -> ownerSvc.createOwnerBlock(
				new OwnerBlockRequest(unitId, LocalDate.now().minusDays(1), LocalDate.now().plusDays(1), "x"), ownerUser))
				.isInstanceOf(BadRequestException.class);
		room.setActive(false);
		assertThatThrownBy(() -> ownerSvc.createOwnerBlock(
				new OwnerBlockRequest(unitId, LocalDate.now().plusDays(1), LocalDate.now().plusDays(2), "x"), ownerUser))
				.isInstanceOf(BadRequestException.class);

		// 6. FinanceLedgerService short FY Jan-Mar + missing PDF
		assertThat(FinanceLedgerService.resolveShortFinancialYear(LocalDate.of(2027, 2, 1))).isEqualTo("26-27");
		InvoiceRepository invRepo = mock(InvoiceRepository.class);
		when(invRepo.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(bookingId, InvoiceType.GUEST_ACCOMMODATION))
				.thenReturn(Optional.of(new InvoiceEntity()));
		FinanceLedgerService fls = new FinanceLedgerService(
				mock(EcoFinanceCalculator.class), mock(PayoutLedgerRepository.class),
				invRepo, mock(InvoicePdfGenerator.class), mock(com.homestay.common.storage.ObjectStorageAdapter.class));
		assertThatThrownBy(() -> fls.loadBookingInvoicePdf(expBooking)).isInstanceOf(ResourceNotFoundException.class);
	}

	@Test
	void iss018_019_020_jainMealsMediaCompensatingDeleteCompletedCancelAndConfigValidation() {
		// 1. PricingService with jainAdults + invalid meal sum
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		TaxRuleRepository taxRepo = mock(TaxRuleRepository.class);
		PricingService pricingSvc = new PricingService(
				unitRepo, propRepo, mock(com.homestay.pricing.repository.PricingOverrideRepository.class),
				mealRepo, mock(CouponRepository.class), taxRepo,
				mock(com.homestay.booking.repository.LeafUnitAvailabilityRepository.class));

		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		UUID mealId = UUID.randomUUID();
		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setState("Uttarakhand");
		prop.setPublished(true);
		prop.setSecurityDepositDefault(BigDecimal.ZERO);

		UnitEntity unit = new UnitEntity();
		ReflectionTestUtils.setField(unit, "id", unitId);
		unit.setPropertyId(propId);
		unit.setUnitType(UnitType.ENTIRE_VILLA);
		unit.setBaseGuests(4);
		unit.setMaxGuests(6);
		unit.setWeekdayPrice(new BigDecimal("5000.00"));
		unit.setWeekendPrice(new BigDecimal("5000.00"));
		unit.setExtraGuestPrice(BigDecimal.ZERO);
		unit.setActive(true);

		MealPlanEntity mp = new MealPlanEntity();
		ReflectionTestUtils.setField(mp, "id", mealId);
		mp.setPropertyId(propId);
		mp.setActive(true);
		mp.setVegAdultPrice(new BigDecimal("500.00"));
		mp.setNonVegAdultPrice(new BigDecimal("700.00"));
		mp.setJainAdultPrice(new BigDecimal("550.00"));
		mp.setChildPrice(new BigDecimal("300.00"));

		TaxRuleEntity tr = new TaxRuleEntity();
		tr.setGstPct(new BigDecimal("12.00"));

		when(unitRepo.findById(unitId)).thenReturn(Optional.of(unit));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(mealRepo.findById(mealId)).thenReturn(Optional.of(mp));
		when(taxRepo.findActiveRule(any(), any())).thenReturn(Optional.of(tr));

		var quote = pricingSvc.calculatePublicQuote(new BookingQuoteRequest(
				unitId, LocalDate.of(2027, 8, 9), LocalDate.of(2027, 8, 10),
				3, 1, mealId, null, 1, 1, 1, "Uttarakhand"));
		assertThat(quote.mealTotal()).isEqualByComparingTo("2050.00");

		assertThatThrownBy(() -> pricingSvc.calculatePublicQuote(new BookingQuoteRequest(
				unitId, LocalDate.of(2027, 8, 9), LocalDate.of(2027, 8, 10),
				3, 0, mealId, null, 1, 1, 0, "Uttarakhand")))
				.isInstanceOf(BadRequestException.class);

		// 2. AdminMediaService caption > 200 & compensating delete on saveAndFlush error
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		com.homestay.common.storage.ObjectStorageAdapter storage = mock(com.homestay.common.storage.ObjectStorageAdapter.class);
		AdminMediaService mediaSvc = new AdminMediaService(mediaRepo, propRepo, storage, new AdminAuditLogger());
		when(propRepo.existsById(propId)).thenReturn(true);
		MockMultipartFile jpg = new MockMultipartFile("file", "a.jpg", "image/jpeg",
				new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00});
		assertThatThrownBy(() -> mediaSvc.upload(propId, jpg, "x".repeat(201), 0, false, UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		when(storage.uploadPublicMedia(any(), any(), any()))
				.thenReturn(new com.homestay.common.storage.StorageResult("properties/p/a.jpg", "http://cdn/a.jpg"));
		when(mediaRepo.saveAndFlush(any())).thenThrow(new RuntimeException("db fail"));
		assertThatThrownBy(() -> mediaSvc.upload(propId, jpg, "ok", 0, false, UUID.randomUUID()))
				.isInstanceOf(RuntimeException.class);
		verify(storage).deletePublicMedia("properties/p/a.jpg");

		// 3. OpsService Jain KOT headcounts & PDF inspection photo rejection
		BookingRepository bookingRepo = mock(BookingRepository.class);
		BookingEntity activeStay = new BookingEntity();
		ReflectionTestUtils.setField(activeStay, "id", UUID.randomUUID());
		activeStay.setBookingCode("HS-JAIN");
		activeStay.setPropertyId(propId);
		activeStay.setUnitId(unitId);
		activeStay.setMealPlanId(mealId);
		activeStay.setVegAdults(1);
		activeStay.setNonVegAdults(1);
		activeStay.setJainAdults(2);
		activeStay.setChildren(1);
		activeStay.setStatus(BookingStatus.CONFIRMED);

		when(propRepo.findAll()).thenReturn(List.of(prop));
		when(bookingRepo.findByPropertyIdInAndCheckInLessThanEqualAndCheckOutGreaterThanAndStatusIn(
				anyList(), any(), any(), anyList())).thenReturn(List.of(activeStay));
		OpsService opsSvc = new OpsService(
				mock(PropertyCaretakerRepository.class), propRepo, unitRepo, mealRepo,
				bookingRepo, mock(GuestKycRepository.class), mock(GuestKycService.class),
				mock(UserRepository.class), storage, mock(OutboxEventRepository.class), new AdminAuditLogger());
		AuthenticatedUser admin = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@t.in");
		var today = opsSvc.getTodayRoster(LocalDate.of(2027, 8, 9), null, admin);
		assertThat(today.mealHeadcounts().jainAdults()).isEqualTo(2);
		assertThat(today.mealHeadcounts().nonVegAdults()).isEqualTo(1);
		assertThat(today.mealHeadcounts().totalMealGuests()).isEqualTo(5);

		when(bookingRepo.findByBookingCode("HS-JAIN")).thenReturn(Optional.of(activeStay));
		MockMultipartFile pdf = new MockMultipartFile("file", "bad.pdf", "application/pdf",
				"%PDF-1.4".getBytes(StandardCharsets.US_ASCII));
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-JAIN", pdf, admin))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> opsSvc.getInspectionPhotoSignedUrl(UUID.randomUUID(), admin))
				.isInstanceOf(ResourceNotFoundException.class);

		// 4. BookingCancellationService rejects COMPLETED bookings
		BookingCancellationService cancelSvc = new BookingCancellationService(
				bookingRepo, mock(AvailabilityBlockRepository.class),
				mock(com.homestay.booking.repository.BookingRefundRepository.class), propRepo, unitRepo,
				mock(LeafUnitResolver.class), mock(RedisLeafUnitLockService.class),
				mock(PaymentGatewayAdapter.class), mock(FinanceLedgerService.class),
				mock(OutboxEventRepository.class), new AdminAuditLogger());
		activeStay.setStatus(BookingStatus.COMPLETED);
		when(bookingRepo.findByBookingCodeForUpdate("HS-JAIN")).thenReturn(Optional.of(activeStay));
		assertThatThrownBy(() -> cancelSvc.cancelBooking("HS-JAIN", UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		// 5. Config @PostConstruct validation checks
		StorageProperties badStorage = new StorageProperties();
		badStorage.setR2Endpoint("https://r2");
		assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(badStorage, "validate"))
				.isInstanceOf(IllegalStateException.class);
		BookingProperties badBooking = new BookingProperties();
		badBooking.setDirectHoldTtlMinutes(1);
		assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(badBooking, "validate"))
				.isInstanceOf(IllegalStateException.class);
		OtpProperties badOtp = new OtpProperties();
		badOtp.setTtlSeconds(0);
		assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(badOtp, "validate"))
				.isInstanceOf(IllegalStateException.class);
		OutboxProperties badOutbox = new OutboxProperties();
		badOutbox.setBatchSize(0);
		assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(badOutbox, "validate"))
				.isInstanceOf(IllegalStateException.class);

		// 6. LocalStubStorageAdapter read/delete + BookingHoldService WHATSAPP TTL bounds
		StorageProperties sp2 = new StorageProperties();
		sp2.setLocalRootDir(tempDir.toString());
		LocalStubStorageAdapter local2 = new LocalStubStorageAdapter(sp2);
		local2.uploadPublicMedia("properties/1/x.jpg", new byte[]{1, 2, 3}, "image/jpeg");
		assertThat(local2.readLocalPublicMedia("properties/1/x.jpg")).hasSize(3);
		local2.deletePublicMedia("properties/1/x.jpg");
		assertThatThrownBy(() -> local2.readLocalPublicMedia("properties/1/missing.jpg"))
				.isInstanceOf(ResourceNotFoundException.class);
		assertThatThrownBy(() -> local2.readPrivateObject("kyc/missing.png"))
				.isInstanceOf(ResourceNotFoundException.class);

		BookingHoldService holdSvc2 = new BookingHoldService(
				bookingRepo, mock(AvailabilityBlockRepository.class), unitRepo, propRepo,
				mock(CouponRepository.class), pricingSvc, mock(LeafUnitResolver.class),
				mock(RedisLeafUnitLockService.class), mock(PaymentGatewayAdapter.class),
				new BookingProperties(), new TransactionTemplate(mock(PlatformTransactionManager.class)));
		BookingHoldRequest waReq = new BookingHoldRequest(
				unitId, LocalDate.now().plusDays(5), LocalDate.now().plusDays(7),
				2, 0, 0, null, null, null, null, null);
		assertThatThrownBy(() -> holdSvc2.createWhatsappHold(waReq, "k1", UUID.randomUUID(), 59))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> holdSvc2.createWhatsappHold(waReq, "k2", UUID.randomUUID(), 361))
				.isInstanceOf(BadRequestException.class);

		// 7. OpsService fallback meal headcount when split=0 + uploadInspectionPhoto PENDING guard
		activeStay.setVegAdults(0);
		activeStay.setNonVegAdults(0);
		activeStay.setJainAdults(0);
		activeStay.setAdults(3);
		assertThat(opsSvc.getTodayRoster(LocalDate.of(2027, 8, 9), null, admin).mealHeadcounts().vegAdults())
				.isEqualTo(3);
		activeStay.setStatus(BookingStatus.PENDING);
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-JAIN", jpg, admin))
				.isInstanceOf(BadRequestException.class);

		// 8. BookingEntity remaining getters + AdminTaxRuleService DataIntegrityViolationException mapping
		activeStay.setPets(2);
		assertThat(activeStay.getPets()).isEqualTo(2);
		activeStay.setRazorpayPaymentLinkId("plink_abc");
		assertThat(activeStay.getRazorpayPaymentLinkId()).isEqualTo("plink_abc");
		activeStay.setRazorpayPaymentId("pay_abc");
		assertThat(activeStay.getRazorpayPaymentId()).isEqualTo("pay_abc");

		when(propRepo.existsById(propId)).thenReturn(false);
		assertThatThrownBy(() -> opsSvc.listCaretakers(propId)).isInstanceOf(ResourceNotFoundException.class);

		GuestKycEntity unverifiedKyc = new GuestKycEntity();
		unverifiedKyc.setVerifiedAt(null);
		activeStay.setStatus(BookingStatus.CONFIRMED);
		when(bookingRepo.findByBookingCodeForUpdate("HS-JAIN")).thenReturn(Optional.of(activeStay));
		when(mock(GuestKycRepository.class).findByBookingId(any())).thenReturn(List.of());
		OpsService opsSvc2 = new OpsService(
				mock(PropertyCaretakerRepository.class), propRepo, unitRepo, mealRepo,
				bookingRepo, mock(GuestKycRepository.class), mock(GuestKycService.class),
				mock(UserRepository.class), storage, mock(OutboxEventRepository.class), new AdminAuditLogger());
		assertThatThrownBy(() -> opsSvc2.markCheckedIn("HS-JAIN", admin)).isInstanceOf(BadRequestException.class);

		TaxRuleRepository taxRepo2 = mock(TaxRuleRepository.class);
		when(taxRepo2.findOverlappingSlabs(any(), any(), any(), any())).thenReturn(List.of());
		when(taxRepo2.saveAndFlush(any())).thenThrow(new org.springframework.dao.DataIntegrityViolationException("excl"));
		com.homestay.pricing.service.AdminTaxRuleService taxSvc = new com.homestay.pricing.service.AdminTaxRuleService(
				taxRepo2, new AdminAuditLogger());
		var taxReq = new com.homestay.pricing.dto.TaxRuleUpsertRequest(
				BigDecimal.ZERO, new BigDecimal("7500"), new BigDecimal("12"),
				LocalDate.of(2026, 4, 1), null, "12%");
		assertThatThrownBy(() -> taxSvc.create(taxReq, UUID.randomUUID())).isInstanceOf(ConflictException.class);
		when(taxRepo2.findById(any())).thenReturn(Optional.of(tr));
		assertThatThrownBy(() -> taxSvc.update(UUID.randomUUID(), taxReq, UUID.randomUUID()))
				.isInstanceOf(ConflictException.class);

		// 9. BookingConfirmationService error guards (CANCELLED, amount mismatch, order payment mismatch)
		PaymentGatewayAdapter gw2 = mock(PaymentGatewayAdapter.class);
		when(gw2.verifyWebhookSignature(anyString(), anyString())).thenReturn(true);
		BookingRepository bRepo2 = mock(BookingRepository.class);
		BookingConfirmationService confirmSvc2 = new BookingConfirmationService(
				gw2, new ObjectMapper(), bRepo2, unitRepo, propRepo, mock(CouponRepository.class),
				mock(AvailabilityBlockRepository.class), new LeafUnitResolver(unitRepo),
				mock(RedisLeafUnitLockService.class), mock(FinanceLedgerService.class),
				mock(OutboxEventRepository.class), new TransactionTemplate(mock(PlatformTransactionManager.class)));

		BookingEntity cancelledB = new BookingEntity();
		ReflectionTestUtils.setField(cancelledB, "id", UUID.randomUUID());
		cancelledB.setBookingCode("HS-CAN");
		cancelledB.setStatus(BookingStatus.CANCELLED);
		cancelledB.setTotalPayable(new BigDecimal("100.00"));
		when(bRepo2.findByRazorpayOrderIdForUpdate("ord_can")).thenReturn(Optional.of(cancelledB));
		assertThatThrownBy(() -> confirmSvc2.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"p1\",\"order_id\":\"ord_can\",\"amount\":10000,\"currency\":\"INR\"}}}}",
				"sig")).isInstanceOf(ConflictException.class);

		cancelledB.setStatus(BookingStatus.CONFIRMED);
		cancelledB.setRazorpayPaymentId("pay_orig");
		assertThatThrownBy(() -> confirmSvc2.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_diff\",\"order_id\":\"ord_can\",\"amount\":10000,\"currency\":\"INR\"}}}}",
				"sig")).isInstanceOf(ConflictException.class);

		cancelledB.setStatus(BookingStatus.PENDING);
		assertThatThrownBy(() -> confirmSvc2.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"p1\",\"order_id\":\"ord_can\",\"amount\":500,\"currency\":\"INR\"}}}}",
				"sig")).isInstanceOf(BadRequestException.class);

		// 10. LocalStubStorageAdapter happy path readPrivateObject
		StorageProperties sp3 = new StorageProperties();
		sp3.setLocalRootDir(tempDir.toString());
		LocalStubStorageAdapter local3 = new LocalStubStorageAdapter(sp3);
		local3.uploadPrivateKyc("kyc/read-ok.png", new byte[]{9, 8, 7}, "image/png");
		assertThat(local3.readPrivateObject("kyc/read-ok.png")).containsExactly(9, 8, 7);

		// 11. BookingConfirmationService DUPLICATE_PAYMENT_ID + HOLD_EXPIRED_CONFLICT
		BookingEntity otherB = new BookingEntity();
		ReflectionTestUtils.setField(otherB, "id", UUID.randomUUID());
		when(bRepo2.findByRazorpayPaymentId("pay_dup")).thenReturn(Optional.of(otherB));
		assertThatThrownBy(() -> confirmSvc2.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_dup\",\"order_id\":\"ord_can\",\"amount\":10000,\"currency\":\"INR\"}}}}",
				"sig")).isInstanceOf(ConflictException.class);

		cancelledB.setStatus(BookingStatus.EXPIRED);
		cancelledB.setPropertyId(propId);
		cancelledB.setUnitId(unitId);
		cancelledB.setCheckIn(LocalDate.of(2027, 9, 1));
		cancelledB.setCheckOut(LocalDate.of(2027, 9, 3));
		when(bRepo2.findByRazorpayPaymentId("pay_new")).thenReturn(Optional.empty());
		UnitEntity r2 = new UnitEntity();
		ReflectionTestUtils.setField(r2, "id", unitId);
		r2.setUnitType(UnitType.ROOM);
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(r2));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(bRepo2.existsActiveOverlappingHoldExcluding(any(), anyList(), any(), any())).thenReturn(true);
		assertThatThrownBy(() -> confirmSvc2.processRazorpayWebhook(
				"{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_new\",\"order_id\":\"ord_can\",\"amount\":10000,\"currency\":\"INR\"}}}}",
				"sig")).isInstanceOf(ConflictException.class);

		// 12. AuthService inactive user on verifyOtp + race on guest signup
		com.homestay.common.auth.UserEntity inactiveGuest = new com.homestay.common.auth.UserEntity();
		ReflectionTestUtils.setField(inactiveGuest, "id", UUID.randomUUID());
		inactiveGuest.setActive(false);
		inactiveGuest.setRole(UserRole.GUEST);
		UserRepository uRepo2 = mock(UserRepository.class);
		StringRedisTemplate redis2 = mock(StringRedisTemplate.class);
		when(redis2.execute(any(), anyList(), any(), any(), anyString())).thenReturn(1L);
		when(uRepo2.findByPhone("+919876543211")).thenReturn(Optional.of(inactiveGuest));
		AuthService authSvc2 = new AuthService(
				uRepo2, redis2, mock(OtpRateLimiter.class), mock(OtpDeliveryAdapter.class),
				mock(JwtTokenProvider.class), mock(PasswordEncoder.class), new OtpProperties(), new AuthProperties());
		assertThatThrownBy(() -> authSvc2.verifyOtp("+919876543211", "123456"))
				.isInstanceOf(com.homestay.common.exception.ForbiddenException.class);

		when(uRepo2.findByPhone("+919876543212")).thenReturn(Optional.empty()).thenReturn(Optional.of(inactiveGuest));
		when(uRepo2.save(any())).thenThrow(new org.springframework.dao.DataIntegrityViolationException("dup"));
		assertThatThrownBy(() -> authSvc2.verifyOtp("+919876543212", "123456"))
				.isInstanceOf(com.homestay.common.exception.ForbiddenException.class);

		// 13. AdminFinanceService loadInvoicePdf missing & blank key guards
		InvoiceRepository invRepo2 = mock(InvoiceRepository.class);
		AdminFinanceService afs2 = new AdminFinanceService(
				mock(PayoutLedgerRepository.class), invRepo2, bRepo2, propRepo, uRepo2,
				mock(OwnerPayoutService.class), local3, new AdminAuditLogger());
		UUID missInvId = UUID.randomUUID();
		when(invRepo2.findById(missInvId)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> afs2.loadInvoicePdf(missInvId)).isInstanceOf(ResourceNotFoundException.class);
		InvoiceEntity blankKeyInv = new InvoiceEntity();
		when(invRepo2.findById(missInvId)).thenReturn(Optional.of(blankKeyInv));
		assertThatThrownBy(() -> afs2.loadInvoicePdf(missInvId)).isInstanceOf(ResourceNotFoundException.class);
	}
}
