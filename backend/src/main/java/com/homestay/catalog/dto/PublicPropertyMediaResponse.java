package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyMediaEntity;
import java.time.Instant;
import java.util.UUID;

/**
 * Public-safe property media projection that intentionally omits internal storage keys (r2Key).
 */
public record PublicPropertyMediaResponse(
		UUID id,
		UUID propertyId,
		String cdnUrl,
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
				e.getCaption(),
				e.getDisplayOrder(),
				e.isHero(),
				e.getCreatedAt());
	}
}
