package com.homestay.common.auth;

import com.homestay.common.config.OtpProperties;
import com.homestay.common.exception.RateLimitExceededException;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/**
 * Atomic Redis rate limiter enforcing max OTP requests per phone within the configured window.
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

	public OtpRateLimiter(StringRedisTemplate redisTemplate, OtpProperties otpProperties) {
		this.redisTemplate = redisTemplate;
		this.otpProperties = otpProperties;
	}

	public void checkAndConsume(String normalizedPhone) {
		String key = "otp:ratelimit:" + normalizedPhone;
		long windowSeconds = otpProperties.getRateLimitWindowMinutes() * 60L;
		Long count = redisTemplate.execute(INCREMENT_WITH_TTL_SCRIPT, List.of(key), String.valueOf(windowSeconds));
		if (count == null) {
			throw new IllegalStateException("OTP rate limiter unavailable");
		}
		if (count > otpProperties.getRateLimitMaxRequests()) {
			Long ttl = redisTemplate.getExpire(key, TimeUnit.SECONDS);
			long retryAfter = (ttl != null && ttl > 0L) ? ttl : windowSeconds;
			throw new RateLimitExceededException(
					"OTP_RATE_LIMIT_EXCEEDED",
					"Too many OTP requests. Please wait before requesting another code.",
					retryAfter);
		}
	}
}
