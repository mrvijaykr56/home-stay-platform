package com.homestay.finance.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.catalog.entity.PropertyEntity;
import java.math.BigDecimal;
import java.math.RoundingMode;
import org.springframework.stereotype.Component;
import com.homestay.finance.dto.EcoLedgerBreakdown;

/**
 * Pure Indian GST E-Commerce Operator (ECO) financial calculator (Section 9(5) vs Section 52 TCS).
 * All monetary outputs use BigDecimal RoundingMode.HALF_UP scale 2. Security deposits are excluded.
 */
@Component
public class EcoFinanceCalculator {

	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100.00");
	private static final BigDecimal COMMISSION_GST_RATE = new BigDecimal("0.18");
	private static final BigDecimal SECTION_52_TCS_RATE = new BigDecimal("0.005");

	public EcoLedgerBreakdown calculateForConfirmedBooking(BookingEntity booking, PropertyEntity property) {
		BigDecimal accommodationGross = booking.getBaseTariff().add(booking.getExtraGuestTotal());
		BigDecimal mealGross = booking.getMealTotal();
		BigDecimal discount = booking.getDiscountAmount();
		BigDecimal preDiscountTotal = accommodationGross.add(mealGross);

		BigDecimal accommodationDiscount = ZERO;
		BigDecimal mealDiscount = ZERO;
		if (preDiscountTotal.compareTo(ZERO) > 0 && discount.compareTo(ZERO) > 0) {
			accommodationDiscount = discount.multiply(accommodationGross)
					.divide(preDiscountTotal, 2, RoundingMode.HALF_UP);
			mealDiscount = discount.subtract(accommodationDiscount).setScale(2, RoundingMode.HALF_UP);
		}

		BigDecimal grossTariff = accommodationGross.subtract(accommodationDiscount).max(ZERO).setScale(2, RoundingMode.HALF_UP);
		BigDecimal mealRevenue = mealGross.subtract(mealDiscount).max(ZERO).setScale(2, RoundingMode.HALF_UP);
		BigDecimal netTaxableSupply = grossTariff.add(mealRevenue).setScale(2, RoundingMode.HALF_UP);

		BigDecimal platformCommission = grossTariff.multiply(property.getCommissionPct())
				.divide(ONE_HUNDRED, 2, RoundingMode.HALF_UP);
		BigDecimal gstOnCommission = platformCommission.multiply(COMMISSION_GST_RATE)
				.setScale(2, RoundingMode.HALF_UP);

		BigDecimal tcsDeducted = ZERO;
		BigDecimal gstPassThrough = ZERO;
		if (property.isGstRegistered()) {
			// CGST Section 52: 0.5% TCS on net taxable value; accommodation GST passed through to registered owner
			tcsDeducted = netTaxableSupply.multiply(SECTION_52_TCS_RATE).setScale(2, RoundingMode.HALF_UP);
			gstPassThrough = booking.getGstAmount().setScale(2, RoundingMode.HALF_UP);
		}

		BigDecimal netOwnerPayout = grossTariff
				.add(mealRevenue)
				.add(gstPassThrough)
				.subtract(platformCommission)
				.subtract(gstOnCommission)
				.subtract(tcsDeducted)
				.setScale(2, RoundingMode.HALF_UP);

		return new EcoLedgerBreakdown(
				grossTariff,
				mealRevenue,
				platformCommission,
				gstOnCommission,
				tcsDeducted,
				netOwnerPayout);
	}

	public EcoLedgerBreakdown calculateRefundAdjustment(EcoLedgerBreakdown original, BigDecimal refundRatio) {
		BigDecimal factor = refundRatio.negate();
		return new EcoLedgerBreakdown(
				original.grossTariff().multiply(factor).setScale(2, RoundingMode.HALF_UP),
				original.mealRevenue().multiply(factor).setScale(2, RoundingMode.HALF_UP),
				original.platformCommission().multiply(factor).setScale(2, RoundingMode.HALF_UP),
				original.gstOnCommission().multiply(factor).setScale(2, RoundingMode.HALF_UP),
				original.tcsDeducted().multiply(factor).setScale(2, RoundingMode.HALF_UP),
				original.netOwnerPayout().multiply(factor).setScale(2, RoundingMode.HALF_UP));
	}
}
