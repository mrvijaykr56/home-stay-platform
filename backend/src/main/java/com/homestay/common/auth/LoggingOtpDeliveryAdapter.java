package com.homestay.common.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
/**
 * Fallback logging OTP adapter retained for direct unit instantiation; runtime profiles use
 * {@link DevOtpDeliveryAdapter} (dev) or {@link ExternalOtpDeliveryAdapter} (!dev).
 */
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
