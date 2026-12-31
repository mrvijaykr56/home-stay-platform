package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import java.time.Instant;
import java.util.UUID;

/**
 * Public-safe property media projection that intentionally omits internal storage keys (r2Key).
 */
public record PublicPropertyMediaResponse(
		UUID id,
		UUID propertyId,
		String cdnUrl,
		PropertyMediaType mediaType,
		String caption,
		int displayOrder,
		boolean hero,
		Instant createdAt
) {
	public static PublicPropertyMediaResponse from(PropertyMediaEntity e) {
		return new PublicPropertyMediaResponse(
				e.getId(),
				e.getPropertyId(),
				e.getCdnUrl(),
				e.getMediaType(),
				e.getCaption(),
				e.getDisplayOrder(),
				e.isHero(),
				e.getCreatedAt());
	}
}
