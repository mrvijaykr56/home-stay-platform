package com.homestay.catalog.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record MealPlanUpsertRequest(
		@NotBlank(message = "Meal plan name is required")
		@Size(max = 100)
		String name,

		@NotNull
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal vegAdultPrice,

		@NotNull
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal nonVegAdultPrice,

		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal jainAdultPrice,

		@NotNull
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal childPrice
) {
	public MealPlanUpsertRequest(String name, BigDecimal vegAdultPrice, BigDecimal nonVegAdultPrice, BigDecimal childPrice) {
		this(name, vegAdultPrice, nonVegAdultPrice, vegAdultPrice, childPrice);
	}
}
