package com.homestay.booking.service;

import com.homestay.booking.dto.BookingCancellationResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.enums.OutboxStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.entity.BookingRefundEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.enums.RefundStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRefundRepository;
import com.homestay.booking.repository.BookingRepository;

@Service
public class BookingCancellationService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

	private final BookingRepository bookingRepository;
	private final AvailabilityBlockRepository blockRepository;
	private final BookingRefundRepository refundRepository;
	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final LeafUnitResolver leafUnitResolver;
	private final RedisLeafUnitLockService redisLockService;
	private final PaymentGatewayAdapter paymentGateway;
	private final FinanceLedgerService financeLedgerService;
	private final OutboxEventRepository outboxRepository;
	private final AdminAuditLogger auditLogger;

	public BookingCancellationService(
			BookingRepository bookingRepository,
			AvailabilityBlockRepository blockRepository,
			BookingRefundRepository refundRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			PaymentGatewayAdapter paymentGateway,
			FinanceLedgerService financeLedgerService,
			OutboxEventRepository outboxRepository,
			AdminAuditLogger auditLogger) {
		this.bookingRepository = bookingRepository;
		this.blockRepository = blockRepository;
		this.refundRepository = refundRepository;
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.leafUnitResolver = leafUnitResolver;
		this.redisLockService = redisLockService;
		this.paymentGateway = paymentGateway;
		this.financeLedgerService = financeLedgerService;
		this.outboxRepository = outboxRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional
	public BookingCancellationResponse cancelBooking(String bookingCode, UUID actorUserId) {
		BookingEntity booking = bookingRepository.findByBookingCodeForUpdate(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));

		if (booking.getStatus() == BookingStatus.CANCELLED || booking.getStatus() == BookingStatus.EXPIRED) {
			throw new BadRequestException("BOOKING_ALREADY_CLOSED", "Booking is already " + booking.getStatus());
		}
		if (booking.getStatus() == BookingStatus.COMPLETED) {
			throw new BadRequestException("BOOKING_COMPLETED_CANNOT_CANCEL",
					"Completed stays cannot be cancelled");
		}

		boolean wasConfirmed = booking.getStatus() == BookingStatus.CONFIRMED
				|| booking.getStatus() == BookingStatus.CHECKED_IN;

		long daysBeforeCheckIn = ChronoUnit.DAYS.between(LocalDate.now(IST), booking.getCheckIn());
		TierResult tier = resolveTier(daysBeforeCheckIn);

		// Free physical ROOM blocks immediately
		blockRepository.deleteByBookingId(booking.getId());
		UnitEntity unit = unitRepository.findById(booking.getUnitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(unit);
		if (TransactionSynchronizationManager.isActualTransactionActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					redisLockService.forceReleaseKeys(resolved.leafRoomIdsAsc(), booking.getCheckIn(), booking.getCheckOut());
				}
			});
		}

		BigDecimal refundAmount = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
		String razorpayRefundId = null;

		if (wasConfirmed) {
			BigDecimal stayCharges = booking.getTotalPayable().subtract(booking.getSecurityDeposit());
			BigDecimal stayRefund = stayCharges.multiply(tier.ratio()).setScale(2, RoundingMode.HALF_UP);
			refundAmount = stayRefund.add(booking.getSecurityDeposit()).setScale(2, RoundingMode.HALF_UP);

			if (refundAmount.compareTo(BigDecimal.ZERO) > 0 && booking.getRazorpayPaymentId() != null) {
				razorpayRefundId = paymentGateway.refundPayment(
						booking.getRazorpayPaymentId(), refundAmount, "refund-" + booking.getId());
			}

			BookingRefundEntity refundRecord = new BookingRefundEntity();
			refundRecord.setBookingId(booking.getId());
			refundRecord.setCancellationTier(tier.code());
			refundRecord.setRefundAmount(refundAmount);
			refundRecord.setRazorpayRefundId(razorpayRefundId);
			boolean processedImmediately = razorpayRefundId != null || refundAmount.compareTo(BigDecimal.ZERO) == 0;
			refundRecord.setStatus(processedImmediately ? RefundStatus.PROCESSED : RefundStatus.INITIATED);
			refundRecord.setInitiatedBy(actorUserId);
			refundRepository.save(refundRecord);

			PropertyEntity property = propertyRepository.findById(booking.getPropertyId())
					.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));
			financeLedgerService.recordCancellationRefundFinance(booking, property, tier.ratio(), refundAmount);
		}

		booking.setStatus(BookingStatus.CANCELLED);
		bookingRepository.save(booking);

		Map<String, Object> outboxPayload = new LinkedHashMap<>();
		outboxPayload.put("bookingCode", booking.getBookingCode());
		outboxPayload.put("cancellationTier", tier.code());
		outboxPayload.put("refundAmount", refundAmount);

		OutboxEventEntity outbox = new OutboxEventEntity();
		outbox.setAggregateType("BOOKING");
		outbox.setAggregateId(booking.getId());
		outbox.setEventType("BOOKING_CANCELLED");
		outbox.setPayload(outboxPayload);
		outbox.setStatus(OutboxStatus.PENDING);
		outboxRepository.save(outbox);

		auditLogger.logMutation(actorUserId, "CANCEL", "BOOKING", booking.getId());
		return new BookingCancellationResponse(
				booking.getBookingCode(),
				booking.getStatus(),
				tier.code(),
				refundAmount,
				razorpayRefundId);
	}

	public static TierResult resolveTier(long daysBeforeCheckIn) {
		if (daysBeforeCheckIn > 14) {
			return new TierResult("FULL_GT_14D", new BigDecimal("1.00"));
		}
		if (daysBeforeCheckIn >= 7) {
			return new TierResult("HALF_7_TO_14D", new BigDecimal("0.50"));
		}
		return new TierResult("NONE_LT_7D", new BigDecimal("0.00"));
	}

	public record TierResult(String code, BigDecimal ratio) {
	}
}
