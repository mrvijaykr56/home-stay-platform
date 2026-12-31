package com.homestay.catalog.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record PropertyUpsertRequest(
		@NotNull(message = "Owner ID is required")
		UUID ownerId,

		@NotBlank(message = "Property name is required")
		@Size(max = 150)
		String name,

		@NotBlank(message = "Slug is required")
		@Size(max = 160)
		@Pattern(regexp = "^[a-z0-9]+(?:-[a-z0-9]+)*$", message = "Slug must be lowercase alphanumeric with hyphens")
		String slug,

		@NotBlank(message = "City is required")
		@Size(max = 80)
		String city,

		@NotBlank(message = "State is required")
		@Size(max = 80)
		String state,

		@NotBlank(message = "Address is required")
		String address,

		@DecimalMin(value = "-90.0", message = "Latitude must be >= -90")
		@DecimalMax(value = "90.0", message = "Latitude must be <= 90")
		@Digits(integer = 3, fraction = 6)
		BigDecimal latitude,

		@DecimalMin(value = "-180.0", message = "Longitude must be >= -180")
		@DecimalMax(value = "180.0", message = "Longitude must be <= 180")
		@Digits(integer = 3, fraction = 6)
		BigDecimal longitude,

		boolean gstRegistered,

		@Size(max = 20)
		String gstin,

		@NotNull(message = "Commission percentage is required")
		@DecimalMin("0.00")
		@DecimalMax("100.00")
		BigDecimal commissionPct,

		@NotNull(message = "Default security deposit is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal securityDepositDefault,

		List<String> amenities,
		Map<String, Object> policies
) {
}
