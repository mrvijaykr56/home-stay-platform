package com.homestay.common.config;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.otp")
public class OtpProperties {

	private long ttlSeconds = 300;
	private long rateLimitMaxRequests = 3;
	private long rateLimitWindowMinutes = 10;
	private long ipRateLimitMaxRequests = 60;
	private long ipVerifyMaxRequests = 120;
	private int maxVerifyAttempts = 5;

	@PostConstruct
	void validate() {
		if (ttlSeconds <= 0 || rateLimitMaxRequests <= 0 || rateLimitWindowMinutes <= 0
				|| ipRateLimitMaxRequests <= 0 || ipVerifyMaxRequests <= 0 || maxVerifyAttempts <= 0) {
			throw new IllegalStateException("All app.otp numeric limits must be > 0");
		}
	}

	public long getTtlSeconds() {
		return ttlSeconds;
	}

	public void setTtlSeconds(long ttlSeconds) {
		this.ttlSeconds = ttlSeconds;
	}

	public long getRateLimitMaxRequests() {
		return rateLimitMaxRequests;
	}

	public void setRateLimitMaxRequests(long rateLimitMaxRequests) {
		this.rateLimitMaxRequests = rateLimitMaxRequests;
	}

	public long getRateLimitWindowMinutes() {
		return rateLimitWindowMinutes;
	}

	public void setRateLimitWindowMinutes(long rateLimitWindowMinutes) {
		this.rateLimitWindowMinutes = rateLimitWindowMinutes;
	}

	public long getIpRateLimitMaxRequests() {
		return ipRateLimitMaxRequests;
	}

	public void setIpRateLimitMaxRequests(long ipRateLimitMaxRequests) {
		this.ipRateLimitMaxRequests = ipRateLimitMaxRequests;
	}

	public long getIpVerifyMaxRequests() {
		return ipVerifyMaxRequests;
	}

	public void setIpVerifyMaxRequests(long ipVerifyMaxRequests) {
		this.ipVerifyMaxRequests = ipVerifyMaxRequests;
	}

	public int getMaxVerifyAttempts() {
		return maxVerifyAttempts;
	}

	public void setMaxVerifyAttempts(int maxVerifyAttempts) {
		this.maxVerifyAttempts = maxVerifyAttempts;
	}
}
