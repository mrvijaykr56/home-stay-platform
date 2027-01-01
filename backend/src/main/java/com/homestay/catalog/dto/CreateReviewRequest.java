package com.homestay.catalog.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateReviewRequest(
		@Min(1) @Max(5) int overallRating,
		@Min(1) @Max(5) int caretakerScore,
		@Min(1) @Max(5) int cleanlinessScore,
		@Min(1) @Max(5) int connectivityScore,
		@Min(1) @Max(5) int warmthScore,
		@NotBlank @Size(min = 10, max = 1200) String comment
) {
}
