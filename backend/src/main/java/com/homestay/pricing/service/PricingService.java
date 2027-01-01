package com.homestay.pricing.service;

import com.homestay.booking.repository.LeafUnitAvailabilityRepository;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.dto.BookingQuoteRequest;
import com.homestay.pricing.dto.BookingQuoteResponse;
import com.homestay.pricing.dto.NightlyRateBreakdown;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;

/**
 * Rule-based stay quote engine using BigDecimal HALF_UP scale-2 precision and dynamic tax_rules lookup.
 * Friday and Saturday nights are treated as weekend nights.
 */
@Service
public class PricingService {

	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100.00");
	private static final BigDecimal TWO = new BigDecimal("2");

	private final UnitRepository unitRepository;
	private final PropertyRepository propertyRepository;
	private final PricingOverrideRepository overrideRepository;
	private final MealPlanRepository mealPlanRepository;
	private final CouponRepository couponRepository;
	private final TaxRuleRepository taxRuleRepository;
	private final LeafUnitAvailabilityRepository availabilityRepository;

	public PricingService(
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			PricingOverrideRepository overrideRepository,
			MealPlanRepository mealPlanRepository,
			CouponRepository couponRepository,
			TaxRuleRepository taxRuleRepository,
			LeafUnitAvailabilityRepository availabilityRepository) {
		this.unitRepository = unitRepository;
		this.propertyRepository = propertyRepository;
		this.overrideRepository = overrideRepository;
		this.mealPlanRepository = mealPlanRepository;
		this.couponRepository = couponRepository;
		this.taxRuleRepository = taxRuleRepository;
		this.availabilityRepository = availabilityRepository;
	}

	@Transactional(readOnly = true)
	public BookingQuoteResponse calculatePublicQuote(BookingQuoteRequest req) {
		return calculateQuote(req, true);
	}

	@Transactional(readOnly = true)
	public BookingQuoteResponse calculateQuote(BookingQuoteRequest req, boolean requirePublishedProperty) {
		if (req.checkIn() == null || req.checkOut() == null || !req.checkOut().isAfter(req.checkIn())) {
			throw new BadRequestException("INVALID_STAY_DATES", "checkOut must be strictly after checkIn");
		}
		long nightsLong = ChronoUnit.DAYS.between(req.checkIn(), req.checkOut());
		if (nightsLong <= 0 || nightsLong > 365) {
			throw new BadRequestException("INVALID_STAY_LENGTH", "Stay length must be between 1 and 365 nights");
		}
		int nights = (int) nightsLong;

		UnitEntity unit = unitRepository.findById(req.unitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		if (!unit.isActive()) {
			throw new BadRequestException("UNIT_INACTIVE", "Selected unit is not active");
		}

		PropertyEntity property = propertyRepository.findById(unit.getPropertyId())
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));
		if (requirePublishedProperty && !property.isPublished()) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Published property not found");
		}

		int totalGuests = req.adults() + req.children();
		if (totalGuests > unit.getMaxGuests()) {
			throw new BadRequestException("MAX_GUESTS_EXCEEDED",
					"Total guests (" + totalGuests + ") exceeds unit max capacity of " + unit.getMaxGuests());
		}

		List<PricingOverrideEntity> overrides = overrideRepository.findOverlappingOverrides(
				unit.getId(), req.checkIn(), req.checkOut());
		for (PricingOverrideEntity override : overrides) {
			if (nights < override.getMinNights()) {
				String label = override.getLabel() != null ? override.getLabel() : "Seasonal dates";
				throw new BadRequestException("MIN_NIGHTS_NOT_MET",
						label + " requires a minimum stay of " + override.getMinNights() + " nights");
			}
		}

		List<NightlyRateBreakdown> nightlyBreakdown = new ArrayList<>(nights);
		BigDecimal baseTariff = ZERO;
		for (int i = 0; i < nights; i++) {
			LocalDate stayDate = req.checkIn().plusDays(i);
			NightlyRateBreakdown nightRate = resolveNightRate(unit, overrides, stayDate);
			nightlyBreakdown.add(nightRate);
			baseTariff = baseTariff.add(nightRate.rate());
		}
		baseTariff = baseTariff.setScale(2, RoundingMode.HALF_UP);

		int extraGuests = Math.max(0, totalGuests - unit.getBaseGuests());
		BigDecimal extraGuestTotal = unit.getExtraGuestPrice()
				.multiply(BigDecimal.valueOf(extraGuests))
				.multiply(BigDecimal.valueOf(nights))
				.setScale(2, RoundingMode.HALF_UP);

		BigDecimal mealTotal = calculateMealTotal(
				req.mealPlanId(), property.getId(), req.adults(), req.children(),
				req.vegAdults(), req.nonVegAdults(), req.jainAdults(), nights);

		BigDecimal preDiscountSubtotal = baseTariff.add(extraGuestTotal).add(mealTotal).setScale(2, RoundingMode.HALF_UP);
		CouponResult couponResult = applyCoupon(req.couponCode(), preDiscountSubtotal);

		BigDecimal discountAmount = couponResult.discountAmount();
		BigDecimal taxableValue = preDiscountSubtotal.subtract(discountAmount).max(ZERO).setScale(2, RoundingMode.HALF_UP);

		BigDecimal accommodationGross = baseTariff.add(extraGuestTotal);
		BigDecimal accommodationDiscount = ZERO;
		if (preDiscountSubtotal.compareTo(ZERO) > 0 && discountAmount.compareTo(ZERO) > 0) {
			accommodationDiscount = discountAmount.multiply(accommodationGross)
					.divide(preDiscountSubtotal, 2, RoundingMode.HALF_UP);
		}
		BigDecimal accommodationNet = accommodationGross.subtract(accommodationDiscount).max(ZERO);
		BigDecimal netNightlyTariff = accommodationNet
				.divide(BigDecimal.valueOf(nights), 2, RoundingMode.HALF_UP);

		TaxRuleEntity taxRule = taxRuleRepository.findActiveRule(req.checkIn(), netNightlyTariff)
				.orElseThrow(() -> new BadRequestException("TAX_RULE_NOT_FOUND",
						"No active GST tax rule configured for nightly tariff " + netNightlyTariff
								+ " on " + req.checkIn()));

		BigDecimal gstPct = taxRule.getGstPct().setScale(2, RoundingMode.HALF_UP);
		boolean interState = req.guestState() != null
				&& !req.guestState().isBlank()
				&& !req.guestState().trim().equalsIgnoreCase(property.getState().trim());

		BigDecimal cgstAmount = ZERO;
		BigDecimal sgstAmount = ZERO;
		BigDecimal igstAmount = ZERO;
		BigDecimal gstAmount;
		if (interState) {
			igstAmount = taxableValue.multiply(gstPct).divide(ONE_HUNDRED, 2, RoundingMode.HALF_UP);
			gstAmount = igstAmount;
		}
		else {
			BigDecimal halfPct = gstPct.divide(TWO, 4, RoundingMode.HALF_UP);
			cgstAmount = taxableValue.multiply(halfPct).divide(ONE_HUNDRED, 2, RoundingMode.HALF_UP);
			sgstAmount = taxableValue.multiply(halfPct).divide(ONE_HUNDRED, 2, RoundingMode.HALF_UP);
			gstAmount = cgstAmount.add(sgstAmount).setScale(2, RoundingMode.HALF_UP);
		}

		// Refundable security deposit is strictly non-taxable liability (0.00 GST)
		BigDecimal securityDeposit = property.getSecurityDepositDefault().setScale(2, RoundingMode.HALF_UP);
		BigDecimal totalPayable = taxableValue.add(gstAmount).add(securityDeposit).setScale(2, RoundingMode.HALF_UP);
		boolean unitAvailable = Boolean.TRUE.equals(
				availabilityRepository.isUnitAvailable(unit.getId(), req.checkIn(), req.checkOut()));
		String ecoMode = property.isGstRegistered() ? "SECTION_52" : "SECTION_9_5";

		return new BookingQuoteResponse(
				property.getId(),
				unit.getId(),
				nights,
				req.adults(),
				req.children(),
				unitAvailable,
				baseTariff,
				extraGuestTotal,
				mealTotal,
				discountAmount,
				couponResult.appliedCode(),
				taxableValue,
				gstPct,
				cgstAmount,
				sgstAmount,
				igstAmount,
				gstAmount,
				securityDeposit,
				totalPayable,
				ecoMode,
				nightlyBreakdown);
	}

	/**
	 * Computes base stay price (baseTariff + extraGuestTotal) without meals/coupons for search card previews.
	 */
	public BigDecimal estimateStayBaseAndExtra(UnitEntity unit, List<PricingOverrideEntity> overrides,
			LocalDate checkIn, LocalDate checkOut, int totalGuests) {
		int nights = (int) ChronoUnit.DAYS.between(checkIn, checkOut);
		BigDecimal baseTariff = ZERO;
		for (int i = 0; i < nights; i++) {
			baseTariff = baseTariff.add(resolveNightRate(unit, overrides, checkIn.plusDays(i)).rate());
		}
		int extraGuests = Math.max(0, totalGuests - unit.getBaseGuests());
		BigDecimal extra = unit.getExtraGuestPrice()
				.multiply(BigDecimal.valueOf(extraGuests))
				.multiply(BigDecimal.valueOf(nights));
		return baseTariff.add(extra).setScale(2, RoundingMode.HALF_UP);
	}

	/**
	 * Resolves the active nightly rate and pricing tier label for calendar availability previews.
	 */
	public NightlyRateBreakdown previewNightlyRate(UnitEntity unit, List<PricingOverrideEntity> overrides,
			LocalDate stayDate) {
		return resolveNightRate(unit, overrides, stayDate);
	}

	private NightlyRateBreakdown resolveNightRate(UnitEntity unit, List<PricingOverrideEntity> overrides,
			LocalDate stayDate) {
		for (PricingOverrideEntity override : overrides) {
			LocalDate start = override.getOverrideDates().startInclusive();
			LocalDate end = override.getOverrideDates().endExclusive();
			if (!stayDate.isBefore(start) && stayDate.isBefore(end)) {
				String source = override.getLabel() != null && !override.getLabel().isBlank()
						? "OVERRIDE:" + override.getLabel()
						: "OVERRIDE";
				return new NightlyRateBreakdown(
						stayDate,
						override.getNightlyPrice().setScale(2, RoundingMode.HALF_UP),
						source);
			}
		}
		DayOfWeek dow = stayDate.getDayOfWeek();
		if (dow == DayOfWeek.FRIDAY || dow == DayOfWeek.SATURDAY) {
			return new NightlyRateBreakdown(
					stayDate,
					unit.getWeekendPrice().setScale(2, RoundingMode.HALF_UP),
					"WEEKEND");
		}
		return new NightlyRateBreakdown(
				stayDate,
				unit.getWeekdayPrice().setScale(2, RoundingMode.HALF_UP),
				"WEEKDAY");
	}

	private BigDecimal calculateMealTotal(
			UUID mealPlanId,
			UUID propertyId,
			int adults,
			int children,
			Integer requestedVegAdults,
			Integer requestedNonVegAdults,
			Integer requestedJainAdults,
			int nights) {
		if (mealPlanId == null) {
			return ZERO;
		}
		MealPlanEntity mealPlan = mealPlanRepository.findById(mealPlanId)
				.orElseThrow(() -> new ResourceNotFoundException("MEAL_PLAN_NOT_FOUND", "Meal plan not found"));
		if (!mealPlan.isActive() || !mealPlan.getPropertyId().equals(propertyId)) {
			throw new BadRequestException("INVALID_MEAL_PLAN", "Selected meal plan is not active for this property");
		}
		int vegAdults = adults;
		int nonVegAdults = 0;
		int jainAdults = 0;
		if (requestedVegAdults != null || requestedNonVegAdults != null || requestedJainAdults != null) {
			vegAdults = requestedVegAdults != null ? requestedVegAdults : 0;
			nonVegAdults = requestedNonVegAdults != null ? requestedNonVegAdults : 0;
			jainAdults = requestedJainAdults != null ? requestedJainAdults : 0;
			if (vegAdults < 0 || nonVegAdults < 0 || jainAdults < 0
					|| vegAdults + nonVegAdults + jainAdults != adults) {
				throw new BadRequestException("INVALID_MEAL_GUEST_COUNT",
						"vegAdults + nonVegAdults + jainAdults must equal total adults (" + adults + ")");
			}
		}
		BigDecimal perNight = mealPlan.getVegAdultPrice().multiply(BigDecimal.valueOf(vegAdults))
				.add(mealPlan.getNonVegAdultPrice().multiply(BigDecimal.valueOf(nonVegAdults)))
				.add(mealPlan.getJainAdultPrice().multiply(BigDecimal.valueOf(jainAdults)))
				.add(mealPlan.getChildPrice().multiply(BigDecimal.valueOf(children)));
		return perNight.multiply(BigDecimal.valueOf(nights)).setScale(2, RoundingMode.HALF_UP);
	}

	private CouponResult applyCoupon(String rawCouponCode, BigDecimal preDiscountSubtotal) {
		if (rawCouponCode == null || rawCouponCode.isBlank()) {
			return new CouponResult(ZERO, null);
		}
		String code = rawCouponCode.trim().toUpperCase();
		CouponEntity coupon = couponRepository.findByCodeIgnoreCase(code)
				.orElseThrow(() -> new BadRequestException("INVALID_COUPON", "Coupon code is invalid"));

		Instant now = Instant.now();
		if (!coupon.isActive() || now.isBefore(coupon.getValidFrom()) || !now.isBefore(coupon.getValidUntil())) {
			throw new BadRequestException("COUPON_EXPIRED_OR_INACTIVE", "Coupon is inactive or expired");
		}
		if (coupon.getUsageLimit() != null && coupon.getUsedCount() >= coupon.getUsageLimit()) {
			throw new BadRequestException("COUPON_USAGE_LIMIT_REACHED", "Coupon redemption limit reached");
		}
		if (preDiscountSubtotal.compareTo(coupon.getMinBookingValue()) < 0) {
			throw new BadRequestException("COUPON_MIN_VALUE_NOT_MET",
					"Minimum booking value of ₹" + coupon.getMinBookingValue() + " required for coupon " + code);
		}

		BigDecimal rawDiscount;
		if (coupon.getDiscountType() == DiscountType.PERCENTAGE) {
			rawDiscount = preDiscountSubtotal.multiply(coupon.getDiscountValue())
					.divide(ONE_HUNDRED, 2, RoundingMode.HALF_UP);
			if (coupon.getMaxDiscount() != null) {
				rawDiscount = rawDiscount.min(coupon.getMaxDiscount().setScale(2, RoundingMode.HALF_UP));
			}
		}
		else {
			rawDiscount = coupon.getDiscountValue().setScale(2, RoundingMode.HALF_UP);
		}
		BigDecimal flooredDiscount = rawDiscount.min(preDiscountSubtotal).max(ZERO).setScale(2, RoundingMode.HALF_UP);
		return new CouponResult(flooredDiscount, coupon.getCode());
	}

	private record CouponResult(BigDecimal discountAmount, String appliedCode) {
	}
}
