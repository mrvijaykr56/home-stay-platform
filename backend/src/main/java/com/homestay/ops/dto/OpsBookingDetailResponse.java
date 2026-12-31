package com.homestay.ops.dto;

import com.homestay.booking.enums.BookingStatus;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record OpsBookingDetailResponse(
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
		List<GuestKycResponse> kycRecords,
		List<OpsInspectionPhotoResponse> inspectionPhotos) {
}
