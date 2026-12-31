package com.homestay.common.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Frictionless dev-profile OTP adapter that logs OTP codes for local verification on localhost:4200.
 */
@Component
@Primary
@Profile("dev")
public class DevOtpDeliveryAdapter implements OtpDeliveryAdapter {

	private static final Logger log = LoggerFactory.getLogger(DevOtpDeliveryAdapter.class);

	@Override
	public void sendOtp(String normalizedPhone, String otpCode, long ttlSeconds) {
		log.info("[DEV OTP] phone={} otp={} ttl={}s", normalizedPhone, otpCode, ttlSeconds);
	}
}
