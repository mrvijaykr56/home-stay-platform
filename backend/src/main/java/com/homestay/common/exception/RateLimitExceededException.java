package com.homestay.common.exception;

import org.springframework.http.HttpStatus;

public class RateLimitExceededException extends ApiException {

	private final long retryAfterSeconds;

	public RateLimitExceededException(String code, String message) {
		this(code, message, 600L);
	}

	public RateLimitExceededException(String code, String message, long retryAfterSeconds) {
		super(HttpStatus.TOO_MANY_REQUESTS, code, message);
		this.retryAfterSeconds = Math.max(1L, retryAfterSeconds);
	}

	public long getRetryAfterSeconds() {
		return retryAfterSeconds;
	}
}
