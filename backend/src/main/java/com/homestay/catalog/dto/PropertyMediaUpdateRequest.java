package com.homestay.catalog.dto;

import com.homestay.catalog.enums.PropertyMediaType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record PropertyMediaUpdateRequest(
		@Size(max = 200)
		String caption,

		@Min(0)
		int displayOrder,

		boolean hero,

		PropertyMediaType mediaType
) {
	public PropertyMediaUpdateRequest(String caption, int displayOrder, boolean hero) {
		this(caption, displayOrder, hero, null);
	}
}
