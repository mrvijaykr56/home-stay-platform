package com.homestay.catalog.dto;

import java.util.List;

public record PropertyReviewsPageResponse(
		PropertyReviewSummaryResponse summary,
		List<PropertyReviewResponse> reviews
) {
}
