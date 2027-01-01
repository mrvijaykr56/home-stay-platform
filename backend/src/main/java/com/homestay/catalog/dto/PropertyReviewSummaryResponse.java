package com.homestay.catalog.dto;

public record PropertyReviewSummaryResponse(
		Double averageRating,
		int reviewCount,
		Double caretakerAvg,
		Double cleanlinessAvg,
		Double connectivityAvg,
		Double warmthAvg
) {
}
