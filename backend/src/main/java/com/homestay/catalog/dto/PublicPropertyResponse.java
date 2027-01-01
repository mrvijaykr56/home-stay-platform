package com.homestay.catalog.dto;

import com.homestay.catalog.entity.PropertyEntity;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Scrubbed public guest view of a published property (excludes ownerId, commissionPct, and GSTIN).
 */
public record PublicPropertyResponse(
		UUID id,
		String name,
		String slug,
		String city,
		String state,
		String address,
		BigDecimal latitude,
		BigDecimal longitude,
		BigDecimal securityDepositDefault,
		List<String> amenities,
		Map<String, Object> policies,
		String heroImageUrl,
		List<String> previewMediaUrls,
		String videoUrl,
		boolean hasPanorama360,
		int bedroomCount,
		int maxGuests,
		BigDecimal startingNightlyPrice,
		BigDecimal stayTotal,
		Integer nights,
		int availableUnitCount,
		Double averageRating,
		int reviewCount
) {
	public static PublicPropertyResponse from(
			PropertyEntity e,
			String heroImageUrl,
			int bedroomCount,
			int maxGuests,
			BigDecimal startingNightlyPrice,
			BigDecimal stayTotal,
			Integer nights,
			int availableUnitCount) {
		return from(
				e,
				heroImageUrl,
				heroImageUrl != null ? List.of(heroImageUrl) : List.of(),
				null,
				false,
				bedroomCount,
				maxGuests,
				startingNightlyPrice,
				stayTotal,
				nights,
				availableUnitCount,
				null,
				0);
	}

	public static PublicPropertyResponse from(
			PropertyEntity e,
			String heroImageUrl,
			List<String> previewMediaUrls,
			int bedroomCount,
			int maxGuests,
			BigDecimal startingNightlyPrice,
			BigDecimal stayTotal,
			Integer nights,
			int availableUnitCount) {
		return from(
				e,
				heroImageUrl,
				previewMediaUrls,
				null,
				false,
				bedroomCount,
				maxGuests,
				startingNightlyPrice,
				stayTotal,
				nights,
				availableUnitCount,
				null,
				0);
	}

	public static PublicPropertyResponse from(
			PropertyEntity e,
			String heroImageUrl,
			List<String> previewMediaUrls,
			String videoUrl,
			boolean hasPanorama360,
			int bedroomCount,
			int maxGuests,
			BigDecimal startingNightlyPrice,
			BigDecimal stayTotal,
			Integer nights,
			int availableUnitCount) {
		return from(
				e,
				heroImageUrl,
				previewMediaUrls,
				videoUrl,
				hasPanorama360,
				bedroomCount,
				maxGuests,
				startingNightlyPrice,
				stayTotal,
				nights,
				availableUnitCount,
				null,
				0);
	}

	public static PublicPropertyResponse from(
			PropertyEntity e,
			String heroImageUrl,
			List<String> previewMediaUrls,
			String videoUrl,
			boolean hasPanorama360,
			int bedroomCount,
			int maxGuests,
			BigDecimal startingNightlyPrice,
			BigDecimal stayTotal,
			Integer nights,
			int availableUnitCount,
			Double averageRating,
			int reviewCount) {
		return new PublicPropertyResponse(
				e.getId(),
				e.getName(),
				e.getSlug(),
				e.getCity(),
				e.getState(),
				e.getAddress(),
				e.getLatitude(),
				e.getLongitude(),
				e.getSecurityDepositDefault(),
				e.getAmenities(),
				e.getPolicies(),
				heroImageUrl,
				previewMediaUrls != null ? previewMediaUrls : List.of(),
				videoUrl,
				hasPanorama360,
				bedroomCount,
				maxGuests,
				startingNightlyPrice,
				stayTotal,
				nights,
				availableUnitCount,
				averageRating,
				reviewCount);
	}
}
