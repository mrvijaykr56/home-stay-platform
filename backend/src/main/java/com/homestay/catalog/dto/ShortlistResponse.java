package com.homestay.catalog.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record ShortlistResponse(
		String shareToken,
		String title,
		LocalDate checkIn,
		LocalDate checkOut,
		int adults,
		int children,
		List<PublicPropertyResponse> properties,
		Map<String, Integer> votes,
		Instant createdAt
) {
}
