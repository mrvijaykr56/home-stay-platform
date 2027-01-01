package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.homestay.booking.controller.AdminBookingController;
import com.homestay.booking.dto.AdminOfflineConfirmRequest;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.AdminManualBookingService;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.booking.service.PaymentGatewayAdapter;
import com.homestay.booking.service.RedisLeafUnitLockService;
import com.homestay.catalog.controller.PublicConfigController;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BookingProperties;
import com.homestay.common.config.BootstrapAdminProperties;
import com.homestay.common.config.CorsProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.PaymentsProperties;
import com.homestay.common.config.PlatformProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.security.ProdSecurityValidator;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.notification.service.NotificationDeliveryService;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.pricing.dto.BookingQuoteResponse;
import com.homestay.pricing.service.PricingService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

class Phase1WhatsappModeTest {

	@Test
	void publicConfigControllerReturnsNormalizedWhatsappDigitsAndPaymentFlag() {
		PaymentsProperties payments = new PaymentsProperties();
		payments.setOnlineEnabled(false);
		PlatformProperties platform = new PlatformProperties();
		platform.setWhatsappConciergeNumber("+91 98765-43210");

		var resp = new PublicConfigController(payments, platform).getConfig();
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(resp.getBody()).isNotNull();
		assertThat(resp.getBody().onlinePaymentsEnabled()).isFalse();
		assertThat(resp.getBody().conciergeWhatsappNumber()).isEqualTo("919876543210");
	}

	@Test
	void prodValidatorAllowsWhatsappOnlyPhase1WithoutRazorpayOrOtpWebhookWhileStillEnforcingR2AndJwt() {
		AuthProperties auth = new AuthProperties();
		auth.setJwtSecret("prod-strong-jwt-signing-secret-with-64-chars-entropy-99887766");
		auth.setCookieSecure(true);

		RazorpayProperties rp = new RazorpayProperties();
		rp.setAllowStub(false);

		NotificationProperties np = new NotificationProperties();

		StorageProperties sp = new StorageProperties();
		sp.setR2Endpoint("https://acct123.r2.cloudflarestorage.com");
		sp.setR2AccessKeyId("r2-access");
		sp.setR2SecretAccessKey("r2-secret");
		sp.setPublicMediaCdnBaseUrl("https://cdn.havenandhearth.in");

		CorsProperties cors = new CorsProperties();
		cors.setAllowedOrigins(List.of("https://havenandhearth.in"));

		PaymentsProperties whatsappOnly = new PaymentsProperties();
		whatsappOnly.setOnlineEnabled(false);

		new ProdSecurityValidator(
				auth, rp, np, sp, cors, new BootstrapAdminProperties(), whatsappOnly, true, false)
				.validateProdPosture();

		// Online payments enabled still strictly rejects missing Razorpay config
		PaymentsProperties onlinePayments = new PaymentsProperties();
		onlinePayments.setOnlineEnabled(true);
		assertThatThrownBy(() -> new ProdSecurityValidator(
				auth, rp, np, sp, cors, new BootstrapAdminProperties(), onlinePayments, true, false)
				.validateProdPosture())
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void holdServiceSkipsRazorpayWhenOnlinePaymentsDisabledForWhatsappHoldsAndRejectsDirectCheckout() {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		AvailabilityBlockRepository blockRepo = mock(AvailabilityBlockRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		PricingService pricingSvc = mock(PricingService.class);
		RedisLeafUnitLockService lockSvc = mock(RedisLeafUnitLockService.class);
		PaymentGatewayAdapter gateway = mock(PaymentGatewayAdapter.class);
		TransactionTemplate tx = mock(TransactionTemplate.class);
		when(tx.execute(any())).thenAnswer(inv -> {
			org.springframework.transaction.support.TransactionCallback<?> cb = inv.getArgument(0);
			return cb.doInTransaction(null);
		});

		PaymentsProperties payments = new PaymentsProperties();
		payments.setOnlineEnabled(false);

		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		UnitEntity unit = new UnitEntity();
		ReflectionTestUtils.setField(unit, "id", unitId);
		unit.setPropertyId(propId);
		unit.setUnitType(UnitType.ROOM);
		unit.setActive(true);

		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Kumaon Ridge Villa");
		prop.setPublished(true);

		when(unitRepo.findById(unitId)).thenReturn(Optional.of(unit));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(pricingSvc.calculateQuote(any(), any(Boolean.class))).thenReturn(new BookingQuoteResponse(
				propId, unitId, 2, 2, 0, true,
				new BigDecimal("10000.00"), BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null,
				new BigDecimal("10000.00"), new BigDecimal("12.00"),
				new BigDecimal("600.00"), new BigDecimal("600.00"), BigDecimal.ZERO, new BigDecimal("1200.00"),
				new BigDecimal("5000.00"), new BigDecimal("16200.00"), "SECTION_9_5", List.of()));
		when(lockSvc.acquireLocks(any(), any(), any(), any()))
				.thenReturn(new RedisLeafUnitLockService.LockHandle(List.of(), "tok"));
		when(bookingRepo.saveAndFlush(any(BookingEntity.class))).thenAnswer(inv -> {
			BookingEntity b = inv.getArgument(0);
			ReflectionTestUtils.setField(b, "id", UUID.randomUUID());
			return b;
		});

		BookingHoldService svc = new BookingHoldService(
				bookingRepo, blockRepo, unitRepo, propRepo, couponRepo, pricingSvc,
				new LeafUnitResolver(unitRepo), lockSvc, gateway, new BookingProperties(), payments, tx);

		BookingHoldRequest req = new BookingHoldRequest(
				unitId, LocalDate.of(2028, 5, 1), LocalDate.of(2028, 5, 3),
				2, 0, 0, null, null, 2, 0, "Uttarakhand");

		assertThatThrownBy(() -> svc.createDirectHold(req, "direct-key-1", UUID.randomUUID()))
				.isInstanceOf(BadRequestException.class);

		var result = svc.createWhatsappHold(req, "wa-key-1", UUID.randomUUID(), 180);
		assertThat(result.response().source()).isEqualTo(BookingSource.WHATSAPP);
		assertThat(result.response().razorpayOrderId()).isNull();
		assertThat(result.response().razorpayKeyId()).isNull();
		assertThat(result.response().paymentLinkUrl()).isNull();
		verifyNoInteractions(gateway);
	}

	@Test
	void confirmOfflinePaymentValidatesConfirmAtomicallyHandlesIdempotencyAndRendersOfflineTemplate() {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		CouponRepository couponRepo = mock(CouponRepository.class);
		AvailabilityBlockRepository blockRepo = mock(AvailabilityBlockRepository.class);
		RedisLeafUnitLockService lockSvc = mock(RedisLeafUnitLockService.class);
		FinanceLedgerService financeSvc = mock(FinanceLedgerService.class);
		OutboxEventRepository outboxRepo = mock(OutboxEventRepository.class);
		InvoiceRepository invoiceRepo = mock(InvoiceRepository.class);

		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		UUID bookingId = UUID.randomUUID();
		UUID adminId = UUID.randomUUID();

		UnitEntity room = new UnitEntity();
		ReflectionTestUtils.setField(room, "id", unitId);
		room.setPropertyId(propId);
		room.setUnitType(UnitType.ROOM);

		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Nanda Skyglass");

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setBookingCode("HS-OFF01");
		booking.setPropertyId(propId);
		booking.setUnitId(unitId);
		booking.setGuestId(UUID.randomUUID());
		booking.setCheckIn(LocalDate.of(2028, 6, 10));
		booking.setCheckOut(LocalDate.of(2028, 6, 12));
		booking.setAdults(2);
		booking.setChildren(0);
		booking.setStatus(BookingStatus.PENDING);
		booking.setSource(BookingSource.WHATSAPP);
		booking.setTotalPayable(new BigDecimal("16200.00"));
		booking.setSecurityDeposit(new BigDecimal("5000.00"));
		booking.setExpiresAt(Instant.now().plusSeconds(3600));

		when(bookingRepo.findByBookingCodeForUpdate("HS-OFF01")).thenReturn(Optional.of(booking));
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(room));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(blockRepo.save(any(AvailabilityBlockEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		when(bookingRepo.save(any(BookingEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		when(outboxRepo.save(any(OutboxEventEntity.class))).thenAnswer(inv -> inv.getArgument(0));

		InvoiceEntity inv = new InvoiceEntity();
		inv.setInvoiceType(InvoiceType.GUEST_ACCOMMODATION);
		inv.setInvoiceNumber("INV/2028-29/00001");
		when(financeSvc.recordConfirmedBookingFinance(booking, prop)).thenReturn(inv);
		when(invoiceRepo.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(bookingId, InvoiceType.GUEST_ACCOMMODATION))
				.thenReturn(Optional.of(inv));

		BookingConfirmationService confirmSvc = new BookingConfirmationService(
				mock(PaymentGatewayAdapter.class), new ObjectMapper(), bookingRepo, unitRepo, propRepo,
				couponRepo, blockRepo, new LeafUnitResolver(unitRepo), lockSvc, financeSvc, outboxRepo,
				new TransactionTemplate(mock(PlatformTransactionManager.class)), new SecurityEventLogger(),
				null, invoiceRepo, new AdminAuditLogger());

		assertThatThrownBy(() -> confirmSvc.confirmOfflinePayment("HS-OFF01", "ab", adminId))
				.isInstanceOf(BadRequestException.class);

		BookingStatusResponse first = confirmSvc.confirmOfflinePayment("hs-off01", "  UPI-UTR-998877  ", adminId);
		assertThat(first.status()).isEqualTo(BookingStatus.CONFIRMED);
		assertThat(first.invoiceNumber()).isEqualTo("INV/2028-29/00001");
		assertThat(booking.getOfflinePaymentReference()).isEqualTo("UPI-UTR-998877");
		assertThat(booking.getRazorpayPaymentId()).isNull();

		// Idempotent replay with same reference returns CONFIRMED cleanly
		BookingStatusResponse replay = confirmSvc.confirmOfflinePayment("HS-OFF01", "UPI-UTR-998877", adminId);
		assertThat(replay.invoiceNumber()).isEqualTo("INV/2028-29/00001");

		// Conflicting payment reference rejects cleanly
		assertThatThrownBy(() -> confirmSvc.confirmOfflinePayment("HS-OFF01", "DIFFERENT-UTR", adminId))
				.isInstanceOf(ConflictException.class);

		// Admin controller delegation check
		AdminBookingController ctrl = new AdminBookingController(mock(AdminManualBookingService.class), confirmSvc);
		AuthenticatedUser adminActor = new AuthenticatedUser(adminId, UserRole.ADMIN, "+919999999999", "admin@t.in");
		var ctrlResp = ctrl.confirmOfflinePayment("HS-OFF01", new AdminOfflineConfirmRequest("UPI-UTR-998877"), adminActor);
		assertThat(ctrlResp.getStatusCode()).isEqualTo(HttpStatus.OK);

		String rendered = NotificationDeliveryService.renderTemplate(
				"WHATSAPP",
				"WHATSAPP_PAYMENT_LINK_CREATED",
				Map.of("bookingCode", "HS-OFF01", "propertyName", "Nanda Skyglass", "holdTtlMinutes", 180));
		assertThat(rendered).contains("UPI / bank transfer as shared by Concierge");
	}
}
