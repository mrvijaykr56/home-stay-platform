package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyEntity;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record PropertyResponse(
		UUID id,
		UUID ownerId,
		String name,
		String slug,
		String city,
		String state,
		String address,
		BigDecimal latitude,
		BigDecimal longitude,
		boolean gstRegistered,
		String gstin,
		BigDecimal commissionPct,
		BigDecimal securityDepositDefault,
		List<String> amenities,
		Map<String, Object> policies,
		boolean published,
		Instant createdAt
) {
	public static PropertyResponse from(PropertyEntity e) {
		return new PropertyResponse(
				e.getId(),
				e.getOwnerId(),
				e.getName(),
				e.getSlug(),
				e.getCity(),
				e.getState(),
				e.getAddress(),
				e.getLatitude(),
				e.getLongitude(),
				e.isGstRegistered(),
				e.getGstin(),
				e.getCommissionPct(),
				e.getSecurityDepositDefault(),
				e.getAmenities(),
				e.getPolicies(),
				e.isPublished(),
				e.getCreatedAt());
	}
}
