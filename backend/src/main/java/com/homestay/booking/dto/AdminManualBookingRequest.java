package com.homestay.booking.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record AdminManualBookingRequest(
		@NotNull UUID unitId,
		@NotBlank String guestPhone,
		@Size(max = 120) String guestName,
		@Email @Size(max = 150) String guestEmail,
		@NotNull LocalDate checkIn,
		@NotNull LocalDate checkOut,
		@Min(1) @Max(30) int adults,
		@Min(0) @Max(20) int children,
		@Min(0) @Max(10) int pets,
		UUID mealPlanId,
		@Size(max = 40) String couponCode,
		@Size(max = 80) String guestState,
		@Min(60) @Max(360) int holdTtlMinutes) {
}
