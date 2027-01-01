package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record AdminBookingSummaryResponse(
		UUID bookingId,
		String bookingCode,
		UUID propertyId,
		String propertyName,
		UUID unitId,
		String unitName,
		String guestName,
		String guestPhone,
		LocalDate checkIn,
		LocalDate checkOut,
		BookingStatus status,
		BookingSource source,
		int holdTtlMinutes,
		BigDecimal totalPayable,
		String paymentLinkUrl,
		Instant expiresAt,
		Instant createdAt,
		String offlinePaymentReference) {
}
