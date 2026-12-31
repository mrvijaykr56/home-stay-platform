package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record BookingHoldResponse(
		UUID bookingId,
		String bookingCode,
		BookingStatus status,
		BookingSource source,
		int holdTtlMinutes,
		String razorpayOrderId,
		String razorpayKeyId,
		long amountInPaise,
		BigDecimal totalPayable,
		Instant expiresAt,
		String paymentLinkUrl
) {
}
