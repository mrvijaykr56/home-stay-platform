package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;

public record BookingCancellationResponse(
		String bookingCode,
		BookingStatus status,
		String cancellationTier,
		BigDecimal refundAmount,
		String razorpayRefundId
) {
}
