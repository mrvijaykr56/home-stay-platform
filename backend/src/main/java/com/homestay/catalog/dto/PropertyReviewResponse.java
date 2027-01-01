package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyReviewEntity;
import java.time.Instant;
import java.util.UUID;

public record PropertyReviewResponse(
		UUID id,
		String guestDisplayName,
		int overallRating,
		int caretakerScore,
		int cleanlinessScore,
		int connectivityScore,
		int warmthScore,
		String comment,
		String stayMonth,
		boolean verifiedStay,
		Instant createdAt
) {
	public static PropertyReviewResponse from(PropertyReviewEntity e) {
		return new PropertyReviewResponse(
				e.getId(),
				e.getGuestDisplayName(),
				e.getOverallRating(),
				e.getCaretakerScore(),
				e.getCleanlinessScore(),
				e.getConnectivityScore(),
				e.getWarmthScore(),
				e.getComment(),
				e.getStayMonth(),
				e.isVerifiedStay(),
				e.getCreatedAt());
	}
}
