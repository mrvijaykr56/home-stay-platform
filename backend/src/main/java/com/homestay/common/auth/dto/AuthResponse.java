package com.homestay.common.auth.dto;

public record AuthResponse(
		String accessToken,
		UserSummaryDto user
) {
}
