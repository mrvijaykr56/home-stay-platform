package com.homestay.booking.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record BookingHoldRequest(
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

		@Min(value = 0, message = "pets cannot be negative")
		@Max(value = 20, message = "pets cannot exceed 20")
		int pets,

		UUID mealPlanId,
		@Size(max = 40) String couponCode,
		@Min(0) Integer vegAdults,
		@Min(0) Integer nonVegAdults,
		@Min(0) Integer jainAdults,
		@Size(max = 80) String guestState
) {
	public BookingHoldRequest(
			UUID unitId,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			int pets,
			UUID mealPlanId,
			String couponCode,
			Integer vegAdults,
			Integer nonVegAdults,
			String guestState) {
		this(unitId, checkIn, checkOut, adults, children, pets, mealPlanId, couponCode,
				vegAdults, nonVegAdults, null, guestState);
	}
}
