package com.homestay.ops.dto;

import java.time.Instant;
import java.util.UUID;

public record OpsSignedUrlResponse(
		UUID kycId,
		String bookingCode,
		String url,
		long expiresInSeconds,
		Instant expiresAt) {
}
