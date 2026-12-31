package com.homestay.common.auth;

public interface OtpDeliveryAdapter {
	void sendOtp(String normalizedPhone, String otpCode, long ttlSeconds);
}
