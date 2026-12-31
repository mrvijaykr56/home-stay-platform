package com.homestay.pricing.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record PricingOverrideUpsertRequest(
		@NotNull(message = "Start date is required")
		LocalDate startDate,

		@NotNull(message = "End date is required")
		LocalDate endDate,

		@NotNull(message = "Nightly price is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal nightlyPrice,

		@Min(value = 1, message = "minNights must be at least 1")
		int minNights,

		@Size(max = 80)
		String label
) {
}
