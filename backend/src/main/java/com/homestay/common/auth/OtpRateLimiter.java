package com.homestay.common.auth;

import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.exception.RateLimitExceededException;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/**
 * Atomic Redis rate limiter enforcing per-phone and per-client-IP quotas within the configured window.
 */
@Component
public class OtpRateLimiter {

	private static final DefaultRedisScript<Long> INCREMENT_WITH_TTL_SCRIPT = new DefaultRedisScript<>(
			"""
			local current = redis.call('INCR', KEYS[1])
			if current == 1 then
			    redis.call('EXPIRE', KEYS[1], ARGV[1])
			end
			return current
			""",
			Long.class
	);

	private final StringRedisTemplate redisTemplate;
	private final OtpProperties otpProperties;
	private final SecurityEventLogger securityEventLogger;

	public OtpRateLimiter(StringRedisTemplate redisTemplate, OtpProperties otpProperties) {
		this(redisTemplate, otpProperties, new SecurityEventLogger());
	}

	@Autowired
	public OtpRateLimiter(
			StringRedisTemplate redisTemplate,
			OtpProperties otpProperties,
			SecurityEventLogger securityEventLogger) {
		this.redisTemplate = redisTemplate;
		this.otpProperties = otpProperties;
		this.securityEventLogger = securityEventLogger;
	}

	public void checkAndConsume(String normalizedPhone) {
		checkSendQuota(normalizedPhone, null);
	}

	public void checkSendQuota(String normalizedPhone, String clientIp) {
		long windowSeconds = otpProperties.getRateLimitWindowMinutes() * 60L;
		consumeOrThrow(
				"otp:ratelimit:" + normalizedPhone,
				otpProperties.getRateLimitMaxRequests(),
				windowSeconds,
				"OTP_RATE_LIMIT_EXCEEDED",
				"Too many OTP requests. Please wait before requesting another code.",
				SecurityEventLogger.maskPhone(normalizedPhone));
		if (clientIp != null && !clientIp.isBlank()) {
			String ipKey = "otp:ratelimit:ip:send:" + AuthService.sha256Hex(clientIp.trim());
			consumeOrThrow(
					ipKey,
					otpProperties.getIpRateLimitMaxRequests(),
					windowSeconds,
					"OTP_IP_RATE_LIMIT_EXCEEDED",
					"Too many OTP requests from this network. Please try again later.",
					"ip_flood");
		}
	}

	public void checkVerifyIpQuota(String clientIp) {
		if (clientIp == null || clientIp.isBlank()) {
			return;
		}
		long windowSeconds = otpProperties.getRateLimitWindowMinutes() * 60L;
		String ipKey = "otp:ratelimit:ip:verify:" + AuthService.sha256Hex(clientIp.trim());
		consumeOrThrow(
				ipKey,
				otpProperties.getIpVerifyMaxRequests(),
				windowSeconds,
				"OTP_VERIFY_RATE_LIMIT_EXCEEDED",
				"Too many verification attempts from this network. Please try again later.",
				"ip_verify_flood");
	}

	private void consumeOrThrow(
			String key,
			long maxRequests,
			long windowSeconds,
			String errorCode,
			String message,
			String maskedActor) {
		Long count = redisTemplate.execute(INCREMENT_WITH_TTL_SCRIPT, List.of(key), String.valueOf(windowSeconds));
		if (count == null) {
			throw new IllegalStateException("OTP rate limiter unavailable");
		}
		if (count > maxRequests) {
			Long ttl = redisTemplate.getExpire(key, TimeUnit.SECONDS);
			long retryAfter = (ttl != null && ttl > 0L) ? ttl : windowSeconds;
			securityEventLogger.logEvent(errorCode, "/api/v1/auth/otp", maskedActor, "limit=" + maxRequests);
			throw new RateLimitExceededException(errorCode, message, retryAfter);
		}
	}
}
