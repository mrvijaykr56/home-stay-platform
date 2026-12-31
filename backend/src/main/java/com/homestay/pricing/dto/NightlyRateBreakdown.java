package com.homestay.pricing.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record NightlyRateBreakdown(
		LocalDate stayDate,
		BigDecimal rate,
		String rateSource
) {
}
