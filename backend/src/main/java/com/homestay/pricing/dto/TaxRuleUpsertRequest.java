package com.homestay.pricing.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record TaxRuleUpsertRequest(
		@NotNull(message = "Minimum nightly tariff is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal minNightlyTariff,

		@DecimalMin("0.01")
		@DecimalMax("99999999.99")
		BigDecimal maxNightlyTariff,

		@NotNull(message = "GST percentage is required")
		@DecimalMin("0.00")
		@DecimalMax("100.00")
		BigDecimal gstPct,

		@NotNull(message = "Effective from date is required")
		LocalDate effectiveFrom,

		LocalDate effectiveTo,

		@NotBlank(message = "Description is required")
		@Size(max = 150)
		String description
) {
}
