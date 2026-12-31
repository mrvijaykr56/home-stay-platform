package com.homestay.ops.dto;

import com.homestay.booking.enums.BookingStatus;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record OpsTodayResponse(
		LocalDate date,
		MealHeadcountDto mealHeadcounts,
		List<OpsBookingSummary> arrivals,
		List<OpsBookingSummary> departures) {

	public record MealHeadcountDto(
			int vegAdults,
			int nonVegAdults,
			int jainAdults,
			int children,
			int totalMealGuests) {
		public MealHeadcountDto(int vegAdults, int nonVegAdults, int children, int totalMealGuests) {
			this(vegAdults, nonVegAdults, 0, children, totalMealGuests);
		}
	}

	public record OpsBookingSummary(
			String bookingCode,
			UUID propertyId,
			String propertyName,
			UUID unitId,
			String unitName,
			String guestName,
			String guestPhone,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			int pets,
			String mealPlanName,
			BookingStatus status,
			int kycCount,
			int verifiedKycCount,
			List<GuestKycResponse> kycRecords) {
	}
}
