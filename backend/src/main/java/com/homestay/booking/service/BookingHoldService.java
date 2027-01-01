package com.homestay.booking.service;

import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.config.BookingProperties;
import com.homestay.common.config.PaymentsProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.service.PricingService;
import com.homestay.pricing.dto.BookingQuoteRequest;
import com.homestay.pricing.dto.BookingQuoteResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;

@Service
public class BookingHoldService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final String CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
	private static final SecureRandom SECURE_RANDOM = new SecureRandom();

	private final BookingRepository bookingRepository;
	private final AvailabilityBlockRepository blockRepository;
	private final UnitRepository unitRepository;
	private final PropertyRepository propertyRepository;
	private final CouponRepository couponRepository;
	private final PricingService pricingService;
	private final LeafUnitResolver leafUnitResolver;
	private final RedisLeafUnitLockService redisLockService;
	private final PaymentGatewayAdapter paymentGateway;
	private final BookingProperties bookingProperties;
	private final PaymentsProperties paymentsProperties;
	private final TransactionTemplate transactionTemplate;

	public BookingHoldService(
			BookingRepository bookingRepository,
			AvailabilityBlockRepository blockRepository,
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			CouponRepository couponRepository,
			PricingService pricingService,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			PaymentGatewayAdapter paymentGateway,
			BookingProperties bookingProperties,
			TransactionTemplate transactionTemplate) {
		this(bookingRepository, blockRepository, unitRepository, propertyRepository, couponRepository,
				pricingService, leafUnitResolver, redisLockService, paymentGateway, bookingProperties,
				new PaymentsProperties(), transactionTemplate);
	}

	@Autowired
	public BookingHoldService(
			BookingRepository bookingRepository,
			AvailabilityBlockRepository blockRepository,
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			CouponRepository couponRepository,
			PricingService pricingService,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			PaymentGatewayAdapter paymentGateway,
			BookingProperties bookingProperties,
			PaymentsProperties paymentsProperties,
			TransactionTemplate transactionTemplate) {
		this.bookingRepository = bookingRepository;
		this.blockRepository = blockRepository;
		this.unitRepository = unitRepository;
		this.propertyRepository = propertyRepository;
		this.couponRepository = couponRepository;
		this.pricingService = pricingService;
		this.leafUnitResolver = leafUnitResolver;
		this.redisLockService = redisLockService;
		this.paymentGateway = paymentGateway;
		this.bookingProperties = bookingProperties;
		this.paymentsProperties = paymentsProperties != null ? paymentsProperties : new PaymentsProperties();
		this.transactionTemplate = transactionTemplate;
	}

	public BookingHoldResult createDirectHold(BookingHoldRequest req, String rawIdempotencyKey, UUID guestUserId) {
		if (!paymentsProperties.isOnlineEnabled()) {
			throw new BadRequestException(
					"ONLINE_PAYMENTS_DISABLED",
					"Direct online checkout is disabled; please reserve via our WhatsApp Concierge desk");
		}
		if (rawIdempotencyKey == null || rawIdempotencyKey.isBlank()) {
			throw new BadRequestException("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is mandatory");
		}
		String idempotencyKey = rawIdempotencyKey.trim();
		if (idempotencyKey.length() > 80) {
			throw new BadRequestException("INVALID_IDEMPOTENCY_KEY", "Idempotency-Key must be at most 80 characters");
		}

		Optional<BookingEntity> existing = bookingRepository.findByIdempotencyKey(idempotencyKey);
		if (existing.isPresent()) {
			BookingEntity b = existing.get();
			if (!b.getGuestId().equals(guestUserId)) {
				throw new ConflictException("IDEMPOTENCY_KEY_CONFLICT",
						"Idempotency-Key is already bound to another user");
			}
			return new BookingHoldResult(toResponse(b, paymentGateway.getPublicKeyId()), true);
		}

		try {
			return createHold(req, idempotencyKey, guestUserId, BookingSource.DIRECT,
					bookingProperties.getDirectHoldTtlMinutes(), true);
		}
		catch (ConflictException | DataIntegrityViolationException ex) {
			Optional<BookingEntity> raceReplay = bookingRepository.findByIdempotencyKey(idempotencyKey);
			if (raceReplay.isPresent() && raceReplay.get().getGuestId().equals(guestUserId)) {
				return new BookingHoldResult(toResponse(raceReplay.get(), paymentGateway.getPublicKeyId()), true);
			}
			throw ex;
		}
	}

	public BookingHoldResult createWhatsappHold(
			BookingHoldRequest req,
			String idempotencyKey,
			UUID guestUserId,
			int requestedTtlMinutes) {
		if (requestedTtlMinutes < bookingProperties.getMinWhatsappHoldTtlMinutes()
				|| requestedTtlMinutes > bookingProperties.getMaxWhatsappHoldTtlMinutes()) {
			throw new BadRequestException("INVALID_WHATSAPP_HOLD_TTL",
					"WHATSAPP hold TTL must be between "
							+ bookingProperties.getMinWhatsappHoldTtlMinutes()
							+ " and " + bookingProperties.getMaxWhatsappHoldTtlMinutes() + " minutes");
		}
		return createHold(req, idempotencyKey, guestUserId, BookingSource.WHATSAPP, requestedTtlMinutes, false);
	}

	private BookingHoldResult createHold(
			BookingHoldRequest req,
			String idempotencyKey,
			UUID guestUserId,
			BookingSource source,
			int holdTtlMinutes,
			boolean requirePublishedProperty) {
		if (req.checkIn() != null && req.checkIn().isBefore(LocalDate.now(IST))) {
			throw new BadRequestException("PAST_CHECKIN_NOT_ALLOWED", "checkIn date cannot be in the past");
		}
		UnitEntity targetUnit = unitRepository.findById(req.unitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		if (!targetUnit.isActive()) {
			throw new BadRequestException("UNIT_INACTIVE", "Selected unit is not active");
		}
		PropertyEntity property = propertyRepository.findById(targetUnit.getPropertyId())
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));
		if (requirePublishedProperty && !property.isPublished()) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Published property not found");
		}

		BookingQuoteResponse quote = pricingService.calculateQuote(
				new BookingQuoteRequest(
						req.unitId(), req.checkIn(), req.checkOut(), req.adults(), req.children(),
						req.mealPlanId(), req.couponCode(), req.vegAdults(), req.nonVegAdults(),
						req.jainAdults(), req.guestState()),
				requirePublishedProperty);

		LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(targetUnit);
		Duration ttl = Duration.ofMinutes(holdTtlMinutes);

		RedisLeafUnitLockService.LockHandle lockHandle = redisLockService.acquireLocks(
				resolved.leafRoomIdsAsc(), req.checkIn(), req.checkOut(), ttl);

		try {
			BookingHoldResponse response = transactionTemplate.execute(status -> {
				// Deterministic unit_id ASC row-level lock prevents deadlocks and DB overlap races
				unitRepository.lockUnitsByIdsOrderByIdAsc(resolved.leafRoomIdsAsc());

				if (blockRepository.existsOverlappingBlock(resolved.leafRoomIdsAsc(), req.checkIn(), req.checkOut())) {
					throw new ConflictException("UNIT_NOT_AVAILABLE",
							"Selected dates conflict with an existing booking or block");
				}
				if (bookingRepository.existsActiveOverlappingHold(
						resolved.relatedBookingUnitIds(), req.checkIn(), req.checkOut())) {
					throw new ConflictException("UNIT_HOLD_CONFLICT",
							"Selected dates are currently held by another checkout session");
				}

				UUID couponId = null;
				if (quote.appliedCouponCode() != null) {
					couponId = couponRepository.findByCodeIgnoreCase(quote.appliedCouponCode())
							.map(CouponEntity::getId)
							.orElse(null);
				}

				Instant now = Instant.now();
				BookingEntity booking = new BookingEntity();
				booking.setBookingCode(generateBookingCode());
				booking.setIdempotencyKey(idempotencyKey);
				booking.setPropertyId(property.getId());
				booking.setUnitId(targetUnit.getId());
				booking.setGuestId(guestUserId);
				booking.setMealPlanId(req.mealPlanId());
				booking.setCouponId(couponId);
				booking.setCheckIn(req.checkIn());
				booking.setCheckOut(req.checkOut());
				booking.setAdults(req.adults());
				booking.setChildren(req.children());
				booking.setPets(req.pets());
				booking.setVegAdults(req.vegAdults() != null ? req.vegAdults() : req.adults());
				booking.setNonVegAdults(req.nonVegAdults() != null ? req.nonVegAdults() : 0);
				booking.setJainAdults(req.jainAdults() != null ? req.jainAdults() : 0);
				booking.setGuestState(req.guestState() != null && !req.guestState().isBlank() ? req.guestState().trim() : null);
				booking.setStatus(BookingStatus.PENDING);
				booking.setSource(source);
				booking.setHoldTtlMinutes(holdTtlMinutes);
				booking.setBaseTariff(quote.baseTariff());
				booking.setExtraGuestTotal(quote.extraGuestTotal());
				booking.setMealTotal(quote.mealTotal());
				booking.setDiscountAmount(quote.discountAmount());
				booking.setCgstAmount(quote.cgstAmount());
				booking.setSgstAmount(quote.sgstAmount());
				booking.setIgstAmount(quote.igstAmount());
				booking.setGstAmount(quote.gstAmount());
				booking.setSecurityDeposit(quote.securityDeposit());
				booking.setTotalPayable(quote.totalPayable());
				booking.setExpiresAt(now.plus(holdTtlMinutes, ChronoUnit.MINUTES));

				BookingEntity saved = bookingRepository.saveAndFlush(booking);

				String keyId = null;
				if (paymentsProperties.isOnlineEnabled()) {
					keyId = paymentGateway.getPublicKeyId();
					if (source == BookingSource.WHATSAPP) {
						PaymentGatewayAdapter.PaymentLinkResult linkResult = paymentGateway.createPaymentLinkDetails(saved, holdTtlMinutes);
						saved.setPaymentLinkUrl(linkResult.shortUrl());
						saved.setRazorpayPaymentLinkId(linkResult.linkId());
						if (linkResult.orderId() != null && !linkResult.orderId().isBlank()) {
							saved.setRazorpayOrderId(linkResult.orderId());
						}
						else {
							PaymentGatewayAdapter.OrderCreationResult order = paymentGateway.createOrder(saved);
							saved.setRazorpayOrderId(order.orderId());
							keyId = order.keyId();
						}
					}
					else {
						PaymentGatewayAdapter.OrderCreationResult order = paymentGateway.createOrder(saved);
						saved.setRazorpayOrderId(order.orderId());
						keyId = order.keyId();
					}
					saved = bookingRepository.save(saved);
				}

				return toResponse(saved, keyId);
			});
			return new BookingHoldResult(response, false);
		}
		catch (RuntimeException ex) {
			redisLockService.releaseOwnedKeys(lockHandle.keys(), lockHandle.token());
			throw ex;
		}
	}

	private static BookingHoldResponse toResponse(BookingEntity b, String razorpayKeyId) {
		long paise = b.getTotalPayable()
				.multiply(new BigDecimal("100"))
				.setScale(0, RoundingMode.HALF_UP)
				.longValueExact();
		return new BookingHoldResponse(
				b.getId(),
				b.getBookingCode(),
				b.getStatus(),
				b.getSource(),
				b.getHoldTtlMinutes(),
				b.getRazorpayOrderId(),
				razorpayKeyId,
				paise,
				b.getTotalPayable(),
				b.getExpiresAt(),
				b.getPaymentLinkUrl());
	}

	private static String generateBookingCode() {
		StringBuilder sb = new StringBuilder("HS-");
		for (int i = 0; i < 8; i++) {
			sb.append(CODE_ALPHABET.charAt(SECURE_RANDOM.nextInt(CODE_ALPHABET.length())));
		}
		return sb.toString();
	}

	public record BookingHoldResult(BookingHoldResponse response, boolean idempotentReplay) {
	}
}
