package com.homestay.common.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.stereotype.Component;

/**
 * Default OTP delivery adapter for local/test environments. Never logs plaintext OTP in production.
 */
@Component
@ConditionalOnMissingBean(value = OtpDeliveryAdapter.class, ignored = LoggingOtpDeliveryAdapter.class)
public class LoggingOtpDeliveryAdapter implements OtpDeliveryAdapter {

	private static final Logger log = LoggerFactory.getLogger(LoggingOtpDeliveryAdapter.class);

	@Override
	public void sendOtp(String normalizedPhone, String otpCode, long ttlSeconds) {
		String masked = normalizedPhone.length() > 4
				? "***" + normalizedPhone.substring(normalizedPhone.length() - 4)
				: "***";
		log.info("OTP dispatched to {} (ttl={}s)", masked, ttlSeconds);
	}
}
