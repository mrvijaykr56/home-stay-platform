package com.homestay.booking.service;

import java.math.BigDecimal;
import com.homestay.booking.entity.BookingEntity;

public interface PaymentGatewayAdapter {

	OrderCreationResult createOrder(BookingEntity booking);

	String createPaymentLink(BookingEntity booking, int holdTtlMinutes);

	default PaymentLinkResult createPaymentLinkDetails(BookingEntity booking, int holdTtlMinutes) {
		return new PaymentLinkResult(null, createPaymentLink(booking, holdTtlMinutes), null);
	}

	String refundPayment(String razorpayPaymentId, BigDecimal refundAmount);

	default String refundPayment(String razorpayPaymentId, BigDecimal refundAmount, String idempotencyKey) {
		return refundPayment(razorpayPaymentId, refundAmount);
	}

	boolean verifyWebhookSignature(String rawBody, String signatureHeader);

	String getPublicKeyId();

	record OrderCreationResult(String orderId, long amountInPaise, String keyId) {
	}

	record PaymentLinkResult(String linkId, String shortUrl, String orderId) {
	}
}
