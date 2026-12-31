package com.homestay.catalog.dto;

import com.homestay.catalog.enums.UnitType;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record UnitUpsertRequest(
		UUID parentUnitId,

		@NotBlank(message = "Unit name is required")
		@Size(max = 120)
		String name,

		@NotNull(message = "Unit type is required")
		UnitType unitType,

		@Min(value = 1, message = "Base guests must be at least 1")
		int baseGuests,

		@Min(value = 1, message = "Max guests must be at least 1")
		int maxGuests,

		@NotNull(message = "Weekday price is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal weekdayPrice,

		@NotNull(message = "Weekend price is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal weekendPrice,

		@NotNull(message = "Extra guest price is required")
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal extraGuestPrice
) {
}
