package com.homestay.pricing.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record BookingQuoteRequest(
		@NotNull(message = "unitId is required")
		UUID unitId,

		@NotNull(message = "checkIn is required")
		LocalDate checkIn,

		@NotNull(message = "checkOut is required")
		LocalDate checkOut,

		@Min(value = 1, message = "At least 1 adult is required")
		@Max(value = 50, message = "adults cannot exceed 50")
		int adults,

		@Min(value = 0, message = "children cannot be negative")
		@Max(value = 50, message = "children cannot exceed 50")
		int children,

		UUID mealPlanId,

		@Size(max = 40, message = "couponCode must be at most 40 characters")
		String couponCode,

		@Min(value = 0, message = "vegAdults cannot be negative")
		Integer vegAdults,

		@Min(value = 0, message = "nonVegAdults cannot be negative")
		Integer nonVegAdults,

		@Min(value = 0, message = "jainAdults cannot be negative")
		Integer jainAdults,

		@Size(max = 80, message = "guestState must be at most 80 characters")
		String guestState
) {
	public BookingQuoteRequest(
			UUID unitId,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			UUID mealPlanId,
			String couponCode,
			Integer vegAdults,
			Integer nonVegAdults,
			String guestState) {
		this(unitId, checkIn, checkOut, adults, children, mealPlanId, couponCode,
				vegAdults, nonVegAdults, null, guestState);
	}
}
