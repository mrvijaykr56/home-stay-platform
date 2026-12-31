package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record BookingStatusResponse(
		String bookingCode,
		BookingStatus status,
		BookingSource source,
		UUID propertyId,
		UUID unitId,
		LocalDate checkIn,
		LocalDate checkOut,
		int adults,
		int children,
		BigDecimal totalPayable,
		BigDecimal securityDeposit,
		String razorpayOrderId,
		Instant expiresAt,
		String invoiceNumber
) {
}
