package com.homestay.catalog.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record PropertyMediaUpdateRequest(
		@Size(max = 200)
		String caption,

		@Min(0)
		int displayOrder,

		boolean hero
) {
}
