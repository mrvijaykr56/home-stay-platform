package com.homestay.catalog.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record AvailabilityDayResponse(
		LocalDate date,
		boolean available,
		BigDecimal nightlyPrice,
		int minNights,
		String rateSource
) {
}
