package com.homestay.booking.service;

import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.enums.OutboxStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;

@Service
public class BookingConfirmationService {

	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100");

	private final PaymentGatewayAdapter paymentGateway;
	private final ObjectMapper objectMapper;
	private final BookingRepository bookingRepository;
	private final UnitRepository unitRepository;
	private final PropertyRepository propertyRepository;
	private final CouponRepository couponRepository;
	private final AvailabilityBlockRepository blockRepository;
	private final LeafUnitResolver leafUnitResolver;
	private final RedisLeafUnitLockService redisLockService;
	private final FinanceLedgerService financeLedgerService;
	private final OutboxEventRepository outboxRepository;
	private final TransactionTemplate transactionTemplate;
	private final SecurityEventLogger securityEventLogger;
	private final BookingStatusEventBus eventBus;

	public BookingConfirmationService(
			PaymentGatewayAdapter paymentGateway,
			ObjectMapper objectMapper,
			BookingRepository bookingRepository,
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			CouponRepository couponRepository,
			AvailabilityBlockRepository blockRepository,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			FinanceLedgerService financeLedgerService,
			OutboxEventRepository outboxRepository,
			TransactionTemplate transactionTemplate) {
		this(paymentGateway, objectMapper, bookingRepository, unitRepository, propertyRepository,
				couponRepository, blockRepository, leafUnitResolver, redisLockService,
				financeLedgerService, outboxRepository, transactionTemplate, new SecurityEventLogger(), null);
	}

	public BookingConfirmationService(
			PaymentGatewayAdapter paymentGateway,
			ObjectMapper objectMapper,
			BookingRepository bookingRepository,
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			CouponRepository couponRepository,
			AvailabilityBlockRepository blockRepository,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			FinanceLedgerService financeLedgerService,
			OutboxEventRepository outboxRepository,
			TransactionTemplate transactionTemplate,
			SecurityEventLogger securityEventLogger) {
		this(paymentGateway, objectMapper, bookingRepository, unitRepository, propertyRepository,
				couponRepository, blockRepository, leafUnitResolver, redisLockService,
				financeLedgerService, outboxRepository, transactionTemplate, securityEventLogger, null);
	}

	@Autowired
	public BookingConfirmationService(
			PaymentGatewayAdapter paymentGateway,
			ObjectMapper objectMapper,
			BookingRepository bookingRepository,
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			CouponRepository couponRepository,
			AvailabilityBlockRepository blockRepository,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			FinanceLedgerService financeLedgerService,
			OutboxEventRepository outboxRepository,
			TransactionTemplate transactionTemplate,
			SecurityEventLogger securityEventLogger,
			BookingStatusEventBus eventBus) {
		this.paymentGateway = paymentGateway;
		this.objectMapper = objectMapper;
		this.bookingRepository = bookingRepository;
		this.unitRepository = unitRepository;
		this.propertyRepository = propertyRepository;
		this.couponRepository = couponRepository;
		this.blockRepository = blockRepository;
		this.leafUnitResolver = leafUnitResolver;
		this.redisLockService = redisLockService;
		this.financeLedgerService = financeLedgerService;
		this.outboxRepository = outboxRepository;
		this.transactionTemplate = transactionTemplate;
		this.securityEventLogger = securityEventLogger;
		this.eventBus = eventBus;
	}

	public void processRazorpayWebhook(String rawBody, String signatureHeader) {
		if (!paymentGateway.verifyWebhookSignature(rawBody, signatureHeader)) {
			securityEventLogger.logEvent(
					"WEBHOOK_SIGNATURE_INVALID", "/api/v1/webhooks/razorpay", "razorpay_webhook", "hmac_mismatch");
			throw new UnauthorizedException("INVALID_WEBHOOK_SIGNATURE", "Invalid Razorpay webhook signature");
		}

		JsonNode root = objectMapper.readTree(rawBody);
		String event = root.hasNonNull("event") ? root.get("event").stringValue() : "";
		if (!"payment.captured".equals(event) && !"payment_link.paid".equals(event)) {
			return;
		}

		JsonNode paymentEntity = root.path("payload").path("payment").path("entity");
		JsonNode paymentLinkEntity = root.path("payload").path("payment_link").path("entity");
		String razorpayPaymentId = paymentEntity.path("id").stringValue(null);
		String razorpayOrderId = paymentEntity.path("order_id").stringValue(null);
		String paymentLinkId = paymentLinkEntity.path("id").stringValue(null);
		long capturedPaise = paymentEntity.path("amount").asLong(-1L);
		String currency = paymentEntity.path("currency").stringValue(null);

		if (razorpayPaymentId == null || (razorpayOrderId == null && paymentLinkId == null) || capturedPaise <= 0) {
			throw new BadRequestException("MALFORMED_WEBHOOK_PAYLOAD", "Missing Razorpay payment or order identifiers");
		}
		if (currency != null && !"INR".equalsIgnoreCase(currency)) {
			throw new BadRequestException("INVALID_PAYMENT_CURRENCY", "Only INR payments are supported");
		}

		transactionTemplate.executeWithoutResult(status -> confirmCapturedPayment(
				razorpayPaymentId, razorpayOrderId, paymentLinkId, capturedPaise));
	}

	private void confirmCapturedPayment(
			String razorpayPaymentId,
			String razorpayOrderId,
			String paymentLinkId,
			long capturedPaise) {
		Optional<BookingEntity> bookingOpt = razorpayOrderId != null
				? bookingRepository.findByRazorpayOrderIdForUpdate(razorpayOrderId)
				: Optional.empty();
		if (bookingOpt.isEmpty() && paymentLinkId != null) {
			bookingOpt = bookingRepository.findByRazorpayPaymentLinkIdForUpdate(paymentLinkId);
		}
		BookingEntity booking = bookingOpt.orElseThrow(() -> new ResourceNotFoundException(
				"BOOKING_NOT_FOUND",
				"No booking found for Razorpay order " + razorpayOrderId));

		bookingRepository.findByRazorpayPaymentId(razorpayPaymentId).ifPresent(existing -> {
			if (!existing.getId().equals(booking.getId())) {
				throw new ConflictException("DUPLICATE_PAYMENT_ID",
						"Razorpay payment ID is already linked to another booking");
			}
		});

		// Idempotent replay check
		if (booking.getStatus() == BookingStatus.CONFIRMED) {
			if (booking.getRazorpayPaymentId() != null && !razorpayPaymentId.equals(booking.getRazorpayPaymentId())) {
				throw new ConflictException("ORDER_PAYMENT_MISMATCH",
						"Order already confirmed with a different Razorpay payment ID");
			}
			return;
		}
		if (booking.getStatus() != BookingStatus.PENDING && booking.getStatus() != BookingStatus.EXPIRED) {
			throw new ConflictException("BOOKING_NOT_CONFIRMABLE",
					"Booking " + booking.getBookingCode() + " is in state " + booking.getStatus());
		}

		long expectedPaise = booking.getTotalPayable()
				.multiply(ONE_HUNDRED)
				.setScale(0, RoundingMode.HALF_UP)
				.longValueExact();
		if (capturedPaise != expectedPaise) {
			throw new BadRequestException("PAYMENT_AMOUNT_MISMATCH",
					"Captured paise " + capturedPaise + " does not match expected " + expectedPaise);
		}

		UnitEntity targetUnit = unitRepository.findById(booking.getUnitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		PropertyEntity property = propertyRepository.findById(booking.getPropertyId())
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));

		LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(targetUnit);
		unitRepository.lockUnitsByIdsOrderByIdAsc(resolved.leafRoomIdsAsc());

		if (blockRepository.existsOverlappingBlock(
				resolved.leafRoomIdsAsc(), booking.getCheckIn(), booking.getCheckOut())) {
			throw new ConflictException("UNIT_NOT_AVAILABLE",
					"Selected dates conflict with an existing confirmed booking or block");
		}
		if ((booking.getStatus() == BookingStatus.EXPIRED || booking.getExpiresAt().isBefore(Instant.now()))
				&& bookingRepository.existsActiveOverlappingHoldExcluding(
						booking.getId(), resolved.relatedBookingUnitIds(), booking.getCheckIn(), booking.getCheckOut())) {
			throw new ConflictException("HOLD_EXPIRED_CONFLICT",
					"Hold expired and dates have already been reserved by another active checkout");
		}

		LocalDateRange stayDates = new LocalDateRange(booking.getCheckIn(), booking.getCheckOut());
		for (UUID leafRoomId : resolved.leafRoomIdsAsc()) {
			AvailabilityBlockEntity block = new AvailabilityBlockEntity();
			block.setUnitId(leafRoomId);
			block.setStayDates(stayDates);
			block.setBlockType(BlockType.BOOKING);
			block.setBookingId(booking.getId());
			block.setReason("Booking " + booking.getBookingCode());
			blockRepository.save(block);
		}

		booking.setStatus(BookingStatus.CONFIRMED);
		booking.setRazorpayPaymentId(razorpayPaymentId);
		bookingRepository.save(booking);

		if (booking.getCouponId() != null) {
			couponRepository.findByIdForUpdate(booking.getCouponId()).ifPresent(c -> {
				if (c.getUsageLimit() != null && c.getUsedCount() >= c.getUsageLimit()) {
					throw new ConflictException("COUPON_USAGE_LIMIT_REACHED", "Coupon redemption limit exceeded");
				}
				c.setUsedCount(c.getUsedCount() + 1);
				couponRepository.save(c);
			});
		}

		InvoiceEntity invoice = financeLedgerService.recordConfirmedBookingFinance(booking, property);

		Map<String, Object> outboxPayload = new LinkedHashMap<>();
		outboxPayload.put("bookingCode", booking.getBookingCode());
		outboxPayload.put("propertyId", property.getId().toString());
		outboxPayload.put("propertyName", property.getName());
		outboxPayload.put("guestId", booking.getGuestId().toString());
		outboxPayload.put("checkIn", booking.getCheckIn().toString());
		outboxPayload.put("checkOut", booking.getCheckOut().toString());
		outboxPayload.put("totalPayable", booking.getTotalPayable());
		if (invoice.getInvoiceType() == InvoiceType.GUEST_ACCOMMODATION) {
			outboxPayload.put("invoiceNumber", invoice.getInvoiceNumber());
		}

		OutboxEventEntity outbox = new OutboxEventEntity();
		outbox.setAggregateType("BOOKING");
		outbox.setAggregateId(booking.getId());
		outbox.setEventType("BOOKING_CONFIRMED");
		outbox.setPayload(outboxPayload);
		outbox.setStatus(OutboxStatus.PENDING);
		outboxRepository.save(outbox);

		String invoiceNumber = invoice.getInvoiceType() == InvoiceType.GUEST_ACCOMMODATION
				? invoice.getInvoiceNumber()
				: null;
		BookingStatusResponse sseSnapshot = new BookingStatusResponse(
				booking.getBookingCode(),
				booking.getStatus(),
				booking.getSource(),
				booking.getPropertyId(),
				booking.getUnitId(),
				booking.getCheckIn(),
				booking.getCheckOut(),
				booking.getAdults(),
				booking.getChildren(),
				booking.getTotalPayable(),
				booking.getSecurityDeposit(),
				booking.getRazorpayOrderId(),
				booking.getExpiresAt(),
				invoiceNumber);

		if (TransactionSynchronizationManager.isActualTransactionActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					redisLockService.forceReleaseKeys(
							resolved.leafRoomIdsAsc(), booking.getCheckIn(), booking.getCheckOut());
					if (eventBus != null) {
						eventBus.publish(sseSnapshot);
					}
				}
			});
		}
		else if (eventBus != null) {
			eventBus.publish(sseSnapshot);
		}
	}
}
