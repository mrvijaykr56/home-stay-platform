package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import java.time.Instant;
import java.util.UUID;

public record PropertyMediaResponse(
		UUID id,
		UUID propertyId,
		String r2Key,
		String cdnUrl,
		PropertyMediaType mediaType,
		String caption,
		int displayOrder,
		boolean hero,
		Instant createdAt
) {
	public static PropertyMediaResponse from(PropertyMediaEntity e) {
		return new PropertyMediaResponse(
				e.getId(),
				e.getPropertyId(),
				e.getR2Key(),
				e.getCdnUrl(),
				e.getMediaType(),
				e.getCaption(),
				e.getDisplayOrder(),
				e.isHero(),
				e.getCreatedAt());
	}
}
