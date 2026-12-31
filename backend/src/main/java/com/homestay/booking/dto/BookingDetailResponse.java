package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record BookingDetailResponse(
		String bookingCode,
		BookingStatus status,
		BookingSource source,
		UUID propertyId,
		String propertyName,
		String propertySlug,
		String propertyCity,
		String propertyAddress,
		BigDecimal latitude,
		BigDecimal longitude,
		UUID unitId,
		String unitName,
		LocalDate checkIn,
		LocalDate checkOut,
		int adults,
		int children,
		int pets,
		BigDecimal baseTariff,
		BigDecimal extraGuestTotal,
		BigDecimal mealTotal,
		BigDecimal discountAmount,
		BigDecimal cgstAmount,
		BigDecimal sgstAmount,
		BigDecimal igstAmount,
		BigDecimal gstAmount,
		BigDecimal securityDeposit,
		BigDecimal totalPayable,
		String razorpayOrderId,
		Instant expiresAt,
		String invoiceNumber
) {
}
