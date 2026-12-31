package com.homestay.pricing.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record BookingQuoteResponse(
		UUID propertyId,
		UUID unitId,
		int nights,
		int adults,
		int children,
		boolean unitAvailable,
		BigDecimal baseTariff,
		BigDecimal extraGuestTotal,
		BigDecimal mealTotal,
		BigDecimal discountAmount,
		String appliedCouponCode,
		BigDecimal taxableValue,
		BigDecimal appliedGstPct,
		BigDecimal cgstAmount,
		BigDecimal sgstAmount,
		BigDecimal igstAmount,
		BigDecimal gstAmount,
		BigDecimal securityDeposit,
		BigDecimal totalPayable,
		String ecoMode,
		List<NightlyRateBreakdown> nightlyBreakdown
) {
}
