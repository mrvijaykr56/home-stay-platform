package com.homestay.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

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
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.pricing.dto.BookingQuoteRequest;
import com.homestay.pricing.dto.BookingQuoteResponse;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.service.PricingService;

class PricingServiceTest {

	private UnitRepository unitRepository;
	private PropertyRepository propertyRepository;
	private PricingOverrideRepository overrideRepository;
	private MealPlanRepository mealPlanRepository;
	private CouponRepository couponRepository;
	private TaxRuleRepository taxRuleRepository;
	private LeafUnitAvailabilityRepository availabilityRepository;
	private PricingService pricingService;

	private UUID propertyId;
	private UUID unitId;
	private PropertyEntity property;
	private UnitEntity unit;

	@BeforeEach
	void setUp() {
		unitRepository = mock(UnitRepository.class);
		propertyRepository = mock(PropertyRepository.class);
		overrideRepository = mock(PricingOverrideRepository.class);
		mealPlanRepository = mock(MealPlanRepository.class);
		couponRepository = mock(CouponRepository.class);
		taxRuleRepository = mock(TaxRuleRepository.class);
		availabilityRepository = mock(LeafUnitAvailabilityRepository.class);
		pricingService = new PricingService(
				unitRepository, propertyRepository, overrideRepository, mealPlanRepository,
				couponRepository, taxRuleRepository, availabilityRepository);

		propertyId = UUID.randomUUID();
		unitId = UUID.randomUUID();

		property = new PropertyEntity();
		property.setId(propertyId);
		property.setState("Maharashtra");
		property.setPublished(true);
		property.setGstRegistered(false);
		property.setSecurityDepositDefault(new BigDecimal("10000.00"));

		unit = new UnitEntity();
		unit.setId(unitId);
		unit.setPropertyId(propertyId);
		unit.setUnitType(UnitType.ENTIRE_VILLA);
		unit.setBaseGuests(4);
		unit.setMaxGuests(6);
		unit.setWeekdayPrice(new BigDecimal("5000.00"));
		unit.setWeekendPrice(new BigDecimal("7000.00"));
		unit.setExtraGuestPrice(new BigDecimal("1000.00"));
		unit.setActive(true);

		when(propertyRepository.findById(propertyId)).thenReturn(Optional.of(property));
		when(unitRepository.findById(unitId)).thenReturn(Optional.of(unit));
		when(overrideRepository.findOverlappingOverrides(eq(unitId), any(), any())).thenReturn(List.of());
		when(availabilityRepository.isUnitAvailable(eq(unitId), any(), any())).thenReturn(true);
	}

	@Test
	void computesWeekdayWeekendOverrideExtraGuestsMealsCouponDynamicGstAndZeroTaxDeposit() {
		// 2027-10-08 is Friday (weekend), 2027-10-09 is Saturday (override), 2027-10-10 is Sunday (weekday)
		LocalDate checkIn = LocalDate.of(2027, 10, 8);
		LocalDate checkOut = LocalDate.of(2027, 10, 11);

		PricingOverrideEntity override = new PricingOverrideEntity();
		override.setUnitId(unitId);
		override.setOverrideDates(new LocalDateRange(LocalDate.of(2027, 10, 9), LocalDate.of(2027, 10, 10)));
		override.setNightlyPrice(new BigDecimal("9000.00"));
		override.setMinNights(2);
		override.setLabel("Festival Night");
		when(overrideRepository.findOverlappingOverrides(unitId, checkIn, checkOut)).thenReturn(List.of(override));

		UUID mealPlanId = UUID.randomUUID();
		MealPlanEntity meal = new MealPlanEntity();
		meal.setId(mealPlanId);
		meal.setPropertyId(propertyId);
		meal.setVegAdultPrice(new BigDecimal("1000.00"));
		meal.setNonVegAdultPrice(new BigDecimal("1200.00"));
		meal.setChildPrice(new BigDecimal("500.00"));
		meal.setActive(true);
		when(mealPlanRepository.findById(mealPlanId)).thenReturn(Optional.of(meal));

		CouponEntity coupon = new CouponEntity();
		coupon.setCode("SAVE10");
		coupon.setDiscountType(DiscountType.PERCENTAGE);
		coupon.setDiscountValue(new BigDecimal("10.00"));
		coupon.setMaxDiscount(new BigDecimal("3500.00"));
		coupon.setMinBookingValue(new BigDecimal("10000.00"));
		coupon.setValidFrom(Instant.now().minus(1, ChronoUnit.DAYS));
		coupon.setValidUntil(Instant.now().plus(10, ChronoUnit.DAYS));
		coupon.setActive(true);
		when(couponRepository.findByCodeIgnoreCase("SAVE10")).thenReturn(Optional.of(coupon));

		TaxRuleEntity slab = new TaxRuleEntity();
		slab.setMinNightlyTariff(new BigDecimal("7500.01"));
		slab.setGstPct(new BigDecimal("18.00"));
		slab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
		when(taxRuleRepository.findActiveRule(eq(checkIn), any())).thenReturn(Optional.of(slab));

		// 4 adults (2 veg + 2 non-veg) + 2 children = 6 guests -> 2 extra guests
		BookingQuoteResponse res = pricingService.calculatePublicQuote(new BookingQuoteRequest(
				unitId, checkIn, checkOut, 4, 2, mealPlanId, "save10", 2, 2, "Maharashtra"));

		// Base tariff: 7000 (Fri) + 9000 (Sat override) + 5000 (Sun) = 21000.00
		assertThat(res.baseTariff()).isEqualByComparingTo("21000.00");
		// Extra guests: 2 * 1000 * 3 nights = 6000.00
		assertThat(res.extraGuestTotal()).isEqualByComparingTo("6000.00");
		// Meals: (2*1000 + 2*1200 + 2*500) * 3 = 5400 * 3 = 16200.00
		assertThat(res.mealTotal()).isEqualByComparingTo("16200.00");
		// Subtotal = 43200.00; 10% = 4320 capped at maxDiscount 3500.00
		assertThat(res.discountAmount()).isEqualByComparingTo("3500.00");
		// Taxable = 39700.00; Intra-state 18% -> 9% CGST + 9% SGST = 3573.00 + 3573.00 = 7146.00
		assertThat(res.taxableValue()).isEqualByComparingTo("39700.00");
		assertThat(res.cgstAmount()).isEqualByComparingTo("3573.00");
		assertThat(res.sgstAmount()).isEqualByComparingTo("3573.00");
		assertThat(res.igstAmount()).isEqualByComparingTo("0.00");
		assertThat(res.gstAmount()).isEqualByComparingTo("7146.00");
		// Security deposit = 10000.00 (0.00 GST) -> Total = 39700 + 7146 + 10000 = 56846.00
		assertThat(res.securityDeposit()).isEqualByComparingTo("10000.00");
		assertThat(res.totalPayable()).isEqualByComparingTo("56846.00");
		assertThat(res.ecoMode()).isEqualTo("SECTION_9_5");
	}

	@Test
	void appliesInterStateIgstAndEnforcesDiscountFloorWithoutNegativeTaxable() {
		LocalDate checkIn = LocalDate.of(2027, 10, 11);
		LocalDate checkOut = LocalDate.of(2027, 10, 12);

		CouponEntity hugeFlatCoupon = new CouponEntity();
		hugeFlatCoupon.setCode("FLAT99K");
		hugeFlatCoupon.setDiscountType(DiscountType.FLAT);
		hugeFlatCoupon.setDiscountValue(new BigDecimal("99000.00"));
		hugeFlatCoupon.setMinBookingValue(BigDecimal.ZERO);
		hugeFlatCoupon.setValidFrom(Instant.now().minus(1, ChronoUnit.DAYS));
		hugeFlatCoupon.setValidUntil(Instant.now().plus(5, ChronoUnit.DAYS));
		hugeFlatCoupon.setActive(true);
		when(couponRepository.findByCodeIgnoreCase("FLAT99K")).thenReturn(Optional.of(hugeFlatCoupon));

		TaxRuleEntity zeroSlab = new TaxRuleEntity();
		zeroSlab.setGstPct(new BigDecimal("12.00"));
		when(taxRuleRepository.findActiveRule(eq(checkIn), any())).thenReturn(Optional.of(zeroSlab));

		BookingQuoteResponse res = pricingService.calculatePublicQuote(new BookingQuoteRequest(
				unitId, checkIn, checkOut, 2, 0, null, "FLAT99K", null, null, "Karnataka"));

		assertThat(res.discountAmount()).isEqualByComparingTo("5000.00");
		assertThat(res.taxableValue()).isEqualByComparingTo("0.00");
		assertThat(res.igstAmount()).isEqualByComparingTo("0.00");
		assertThat(res.totalPayable()).isEqualByComparingTo("10000.00");
	}

	@Test
	void rejectsMinNightsViolationMissingTaxRuleAndMaxGuests() {
		LocalDate checkIn = LocalDate.of(2027, 10, 9);
		LocalDate checkOut = LocalDate.of(2027, 10, 10);

		PricingOverrideEntity minStayOverride = new PricingOverrideEntity();
		minStayOverride.setUnitId(unitId);
		minStayOverride.setOverrideDates(new LocalDateRange(checkIn, checkOut));
		minStayOverride.setNightlyPrice(new BigDecimal("9000.00"));
		minStayOverride.setMinNights(3);
		minStayOverride.setLabel("Diwali");
		when(overrideRepository.findOverlappingOverrides(unitId, checkIn, checkOut))
				.thenReturn(List.of(minStayOverride));

		assertThatThrownBy(() -> pricingService.calculatePublicQuote(new BookingQuoteRequest(
				unitId, checkIn, checkOut, 2, 0, null, null, null, null, null)))
				.isInstanceOf(BadRequestException.class)
				.hasMessageContaining("minimum stay of 3 nights");

		assertThatThrownBy(() -> pricingService.calculatePublicQuote(new BookingQuoteRequest(
				unitId, checkIn, checkOut.plusDays(2), 7, 0, null, null, null, null, null)))
				.isInstanceOf(BadRequestException.class)
				.hasMessageContaining("exceeds unit max capacity");

		when(overrideRepository.findOverlappingOverrides(eq(unitId), any(), any())).thenReturn(List.of());
		when(taxRuleRepository.findActiveRule(any(), any())).thenReturn(Optional.empty());
		assertThatThrownBy(() -> pricingService.calculatePublicQuote(new BookingQuoteRequest(
				unitId, checkIn, checkOut, 2, 0, null, null, null, null, null)))
				.isInstanceOf(BadRequestException.class)
				.hasMessageContaining("No active GST tax rule");
	}
}
