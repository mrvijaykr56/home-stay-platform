package com.homestay.catalog.service;

import com.homestay.booking.repository.LeafUnitAvailabilityRepository;
import com.homestay.catalog.dto.MealPlanResponse;
import com.homestay.catalog.dto.PublicPropertyDetailResponse;
import com.homestay.catalog.dto.PublicPropertyMediaResponse;
import com.homestay.catalog.dto.PublicPropertyResponse;
import com.homestay.catalog.dto.UnitResponse;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.service.PricingService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;

@Service
public class PropertySearchService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final int MAX_SEARCH_NIGHTS = 365;
	private static final int MAX_GUEST_COUNT = 50;

	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final PropertyMediaRepository mediaRepository;
	private final MealPlanRepository mealPlanRepository;
	private final PricingOverrideRepository overrideRepository;
	private final LeafUnitAvailabilityRepository availabilityRepository;
	private final PricingService pricingService;

	public PropertySearchService(
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			PropertyMediaRepository mediaRepository,
			MealPlanRepository mealPlanRepository,
			PricingOverrideRepository overrideRepository,
			LeafUnitAvailabilityRepository availabilityRepository,
			PricingService pricingService) {
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.mediaRepository = mediaRepository;
		this.mealPlanRepository = mealPlanRepository;
		this.overrideRepository = overrideRepository;
		this.availabilityRepository = availabilityRepository;
		this.pricingService = pricingService;
	}

	@Transactional(readOnly = true)
	public Page<PublicPropertyResponse> search(
			String city,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			Boolean pool,
			Boolean petFriendly,
			Integer bedrooms,
			BigDecimal minPrice,
			BigDecimal maxPrice,
			Pageable pageable) {
		return search(city, checkIn, checkOut, adults, children, 0, pool, petFriendly, null, null, bedrooms, minPrice, maxPrice, pageable);
	}

	@Transactional(readOnly = true)
	public Page<PublicPropertyResponse> search(
			String city,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			int pets,
			Boolean pool,
			Boolean petFriendly,
			Boolean lawn,
			Boolean wifi,
			Integer bedrooms,
			BigDecimal minPrice,
			BigDecimal maxPrice,
			Pageable pageable) {
		return search(city, checkIn, checkOut, adults, children, pets, pool, petFriendly, lawn, wifi,
				null, null, bedrooms, minPrice, maxPrice, pageable);
	}

	@Transactional(readOnly = true)
	public Page<PublicPropertyResponse> search(
			String city,
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			int pets,
			Boolean pool,
			Boolean petFriendly,
			Boolean lawn,
			Boolean wifi,
			String tag,
			String sort,
			Integer bedrooms,
			BigDecimal minPrice,
			BigDecimal maxPrice,
			Pageable pageable) {
		validateSearchInputs(checkIn, checkOut, adults, children, pets, bedrooms, minPrice, maxPrice);
		int totalGuests = adults + children;
		boolean hasDates = checkIn != null && checkOut != null;
		Integer nights = hasDates ? (int) ChronoUnit.DAYS.between(checkIn, checkOut) : null;
		boolean requirePetFriendly = Boolean.TRUE.equals(petFriendly) || pets > 0;

		List<PropertyEntity> published = propertyRepository.findByPublishedTrue(Pageable.unpaged()).getContent().stream()
				.filter(p -> matchesCity(p, city))
				.filter(p -> !Boolean.TRUE.equals(pool) || hasAmenityToken(p, "pool"))
				.filter(p -> !requirePetFriendly || hasAmenityToken(p, "petfriendly", "petsallowed"))
				.filter(p -> !Boolean.TRUE.equals(lawn) || hasAmenityToken(p, "lawn"))
				.filter(p -> !Boolean.TRUE.equals(wifi) || hasAmenityToken(p, "wifi"))
				.toList();

		if (published.isEmpty()) {
			return Page.empty(pageable);
		}

		List<UUID> propertyIds = published.stream().map(PropertyEntity::getId).toList();
		Map<UUID, List<UnitEntity>> unitsByProperty = unitRepository
				.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(propertyIds)
				.stream().collect(Collectors.groupingBy(UnitEntity::getPropertyId));
		Map<UUID, List<PropertyMediaEntity>> mediaByProperty = mediaRepository
				.findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(propertyIds)
				.stream().collect(Collectors.groupingBy(PropertyMediaEntity::getPropertyId));

		Set<UUID> availableUnitIds = hasDates
				? new HashSet<>(availabilityRepository.findAvailableUnitIds(checkIn, checkOut, totalGuests))
				: Set.of();

		Set<UUID> candidateUnitIds = (hasDates && !availableUnitIds.isEmpty())
				? unitsByProperty.values().stream()
						.flatMap(List::stream)
						.map(UnitEntity::getId)
						.filter(availableUnitIds::contains)
						.collect(Collectors.toSet())
				: Set.of();
		Map<UUID, List<PricingOverrideEntity>> overridesByUnit = loadOverlappingOverridesByUnit(
				candidateUnitIds, checkIn, checkOut);

		List<PublicPropertyResponse> matched = new ArrayList<>();
		for (PropertyEntity property : published) {
			List<UnitEntity> allUnits = unitsByProperty.getOrDefault(property.getId(), List.of());
			if (allUnits.isEmpty()) {
				continue;
			}
			int bedroomCount = (int) allUnits.stream().filter(u -> u.getUnitType() == UnitType.ROOM).count();
			if (bedrooms != null && bedroomCount < bedrooms) {
				continue;
			}
			int maxGuests = allUnits.stream().mapToInt(UnitEntity::getMaxGuests).max().orElse(0);
			if (maxGuests < totalGuests) {
				continue;
			}

			List<UnitEntity> matchingUnits = hasDates
					? allUnits.stream()
							.filter(u -> availableUnitIds.contains(u.getId()))
							.filter(u -> meetsMinNights(overridesByUnit.getOrDefault(u.getId(), List.of()), nights))
							.toList()
					: allUnits.stream().filter(u -> u.getMaxGuests() >= totalGuests).toList();

			if (matchingUnits.isEmpty()) {
				continue;
			}
			if (!matchesTag(property, allUnits, matchingUnits, maxGuests, tag)) {
				continue;
			}

			BigDecimal startingNightly = matchingUnits.stream()
					.map(UnitEntity::getWeekdayPrice)
					.min(BigDecimal::compareTo)
					.orElse(null);

			BigDecimal stayTotal = null;
			if (hasDates) {
				stayTotal = matchingUnits.stream()
						.map(u -> pricingService.estimateStayBaseAndExtra(
								u, overridesByUnit.getOrDefault(u.getId(), List.of()),
								checkIn, checkOut, totalGuests))
						.min(BigDecimal::compareTo)
						.orElse(null);
			}

			BigDecimal effectivePrice = hasDates ? stayTotal : startingNightly;
			if (minPrice != null && (effectivePrice == null || effectivePrice.compareTo(minPrice) < 0)) {
				continue;
			}
			if (maxPrice != null && (effectivePrice == null || effectivePrice.compareTo(maxPrice) > 0)) {
				continue;
			}

			List<PropertyMediaEntity> media = mediaByProperty.getOrDefault(property.getId(), List.of());
			MediaProjection projection = projectMedia(media);

			matched.add(PublicPropertyResponse.from(
					property,
					projection.heroImageUrl(),
					projection.previewMediaUrls(),
					projection.videoUrl(),
					projection.hasPanorama360(),
					bedroomCount,
					maxGuests,
					startingNightly,
					stayTotal,
					nights,
					matchingUnits.size()));
		}

		sortResponses(matched, sort);

		if (pageable == null || pageable.isUnpaged()) {
			return new PageImpl<>(matched);
		}
		long offset = pageable.getOffset();
		if (offset >= matched.size()) {
			return new PageImpl<>(List.of(), pageable, matched.size());
		}
		int start = (int) offset;
		int end = (int) Math.min((long) start + pageable.getPageSize(), matched.size());
		return new PageImpl<>(matched.subList(start, end), pageable, matched.size());
	}

	@Transactional(readOnly = true)
	public PublicPropertyDetailResponse getPublishedDetail(
			String slug, LocalDate checkIn, LocalDate checkOut, int adults, int children) {
		validateSearchInputs(checkIn, checkOut, adults, children, 0, null, null, null);
		PropertyEntity property = propertyRepository.findBySlugAndPublishedTrue(slug.trim().toLowerCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Published property not found"));

		List<UnitEntity> unitEntities = unitRepository
				.findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(property.getId());
		List<UnitResponse> units = unitEntities.stream().map(UnitResponse::from).toList();
		List<PropertyMediaEntity> mediaEntities = mediaRepository
				.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(property.getId());
		List<PublicPropertyMediaResponse> media = mediaEntities
				.stream().map(PublicPropertyMediaResponse::from).toList();
		List<MealPlanResponse> mealPlans = mealPlanRepository
				.findByPropertyIdAndActiveTrueOrderByNameAsc(property.getId())
				.stream().map(MealPlanResponse::from).toList();

		List<UUID> availableUnitIds = null;
		if (checkIn != null && checkOut != null) {
			int totalGuests = adults + children;
			int nights = (int) ChronoUnit.DAYS.between(checkIn, checkOut);
			Set<UUID> allAvailable = new HashSet<>(
					availabilityRepository.findAvailableUnitIds(checkIn, checkOut, totalGuests));
			List<UUID> availableCandidateIds = unitEntities.stream()
					.map(UnitEntity::getId)
					.filter(allAvailable::contains)
					.toList();
			Map<UUID, List<PricingOverrideEntity>> overridesByUnit = loadOverlappingOverridesByUnit(
					availableCandidateIds, checkIn, checkOut);
			availableUnitIds = availableCandidateIds.stream()
					.filter(id -> meetsMinNights(overridesByUnit.getOrDefault(id, List.of()), nights))
					.toList();
		}

		MediaProjection projection = projectMedia(mediaEntities);
		int bedrooms = (int) unitEntities.stream().filter(u -> u.getUnitType() == UnitType.ROOM).count();
		int maxGuests = unitEntities.stream().mapToInt(UnitEntity::getMaxGuests).max().orElse(0);
		BigDecimal startingNightly = unitEntities.stream()
				.map(UnitEntity::getWeekdayPrice)
				.min(BigDecimal::compareTo)
				.orElse(null);
		int availableCount = availableUnitIds != null ? availableUnitIds.size() : units.size();

		PublicPropertyResponse summary = PublicPropertyResponse.from(
				property,
				projection.heroImageUrl(),
				projection.previewMediaUrls(),
				projection.videoUrl(),
				projection.hasPanorama360(),
				bedrooms,
				maxGuests,
				startingNightly,
				null,
				null,
				availableCount);
		return new PublicPropertyDetailResponse(summary, units, media, mealPlans, availableUnitIds);
	}

	private record MediaProjection(
			String heroImageUrl,
			List<String> previewMediaUrls,
			String videoUrl,
			boolean hasPanorama360) {
	}

	private static MediaProjection projectMedia(List<PropertyMediaEntity> media) {
		List<PropertyMediaEntity> stills = media.stream()
				.filter(m -> m.getMediaType() != PropertyMediaType.VIDEO)
				.toList();
		String heroUrl = stills.stream()
				.filter(m -> m.getMediaType() == PropertyMediaType.IMAGE)
				.map(PropertyMediaEntity::getCdnUrl)
				.findFirst()
				.orElseGet(() -> stills.isEmpty() ? null : stills.get(0).getCdnUrl());
		List<String> previewUrls = stills.stream()
				.filter(m -> m.getMediaType() == PropertyMediaType.IMAGE)
				.limit(5)
				.map(PropertyMediaEntity::getCdnUrl)
				.toList();
		if (previewUrls.isEmpty()) {
			previewUrls = stills.stream().limit(5).map(PropertyMediaEntity::getCdnUrl).toList();
		}
		String videoUrl = media.stream()
				.filter(m -> m.getMediaType() == PropertyMediaType.VIDEO)
				.map(PropertyMediaEntity::getCdnUrl)
				.findFirst()
				.orElse(null);
		boolean hasPanorama360 = media.stream()
				.anyMatch(m -> m.getMediaType() == PropertyMediaType.PANORAMA_360);
		return new MediaProjection(heroUrl, previewUrls, videoUrl, hasPanorama360);
	}

	private Map<UUID, List<PricingOverrideEntity>> loadOverlappingOverridesByUnit(
			Collection<UUID> unitIds, LocalDate checkIn, LocalDate checkOut) {
		if (unitIds.isEmpty()) {
			return Map.of();
		}
		return overrideRepository.findOverlappingOverridesByUnitIds(unitIds, checkIn, checkOut)
				.stream()
				.collect(Collectors.groupingBy(PricingOverrideEntity::getUnitId));
	}

	private static boolean meetsMinNights(List<PricingOverrideEntity> overrides, int nights) {
		for (PricingOverrideEntity override : overrides) {
			if (nights < override.getMinNights()) {
				return false;
			}
		}
		return true;
	}

	private static void validateSearchInputs(
			LocalDate checkIn,
			LocalDate checkOut,
			int adults,
			int children,
			int pets,
			Integer bedrooms,
			BigDecimal minPrice,
			BigDecimal maxPrice) {
		if (adults < 1 || children < 0 || pets < 0 || adults > MAX_GUEST_COUNT || children > MAX_GUEST_COUNT) {
			throw new BadRequestException("INVALID_GUEST_COUNTS", "adults must be 1..50 and children/pets >= 0");
		}
		if (bedrooms != null && bedrooms < 0) {
			throw new BadRequestException("INVALID_BEDROOMS", "bedrooms cannot be negative");
		}
		if (minPrice != null && minPrice.compareTo(BigDecimal.ZERO) < 0) {
			throw new BadRequestException("INVALID_PRICE_RANGE", "minPrice cannot be negative");
		}
		if (maxPrice != null && maxPrice.compareTo(BigDecimal.ZERO) < 0) {
			throw new BadRequestException("INVALID_PRICE_RANGE", "maxPrice cannot be negative");
		}
		if (minPrice != null && maxPrice != null && minPrice.compareTo(maxPrice) > 0) {
			throw new BadRequestException("INVALID_PRICE_RANGE", "minPrice cannot exceed maxPrice");
		}
		if ((checkIn == null) != (checkOut == null)) {
			throw new BadRequestException("INVALID_SEARCH_DATES", "Both checkIn and checkOut must be provided together");
		}
		if (checkIn != null) {
			if (!checkOut.isAfter(checkIn)) {
				throw new BadRequestException("INVALID_SEARCH_DATES", "checkOut must be strictly after checkIn");
			}
			long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
			if (nights > MAX_SEARCH_NIGHTS) {
				throw new BadRequestException("INVALID_SEARCH_DATES", "Stay length cannot exceed 365 nights");
			}
			if (checkIn.isBefore(LocalDate.now(IST))) {
				throw new BadRequestException("INVALID_SEARCH_DATES", "checkIn cannot be in the past");
			}
		}
	}

	private static boolean matchesCity(PropertyEntity property, String cityQuery) {
		if (cityQuery == null || cityQuery.isBlank()) {
			return true;
		}
		String normalizedQuery = cityQuery.trim().toLowerCase(Locale.ROOT).replace('-', ' ');
		return property.getCity().trim().toLowerCase(Locale.ROOT).replace('-', ' ').equals(normalizedQuery);
	}

	private static boolean hasAmenityToken(PropertyEntity property, String... normalizedTokens) {
		if (property.getAmenities() == null) {
			return false;
		}
		for (String amenity : property.getAmenities()) {
			if (amenity == null) {
				continue;
			}
			String compact = amenity.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
			for (String token : normalizedTokens) {
				if (compact.contains(token)) {
					return true;
				}
			}
		}
		return false;
	}

	private static boolean matchesTag(
			PropertyEntity property,
			List<UnitEntity> allUnits,
			List<UnitEntity> matchingUnits,
			int maxGuests,
			String rawTag) {
		if (rawTag == null || rawTag.isBlank() || "all".equalsIgnoreCase(rawTag.trim())) {
			return true;
		}
		String tag = rawTag.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
		return switch (tag) {
			case "snow", "snowviews" -> hasAmenityToken(property, "snow", "nandadevi", "peak", "winter");
			case "fireplace", "privatefireplace" -> hasAmenityToken(property, "fireplace", "hearth", "stove", "bonfire")
					|| policyContains(property, "heatingType", "fireplace", "hearth", "stove");
			case "forest", "deodarforest" -> hasAmenityToken(property, "deodar", "cedar", "pine", "forest", "orchard");
			case "chef", "chefoncall" -> hasAmenityToken(property, "chef", "kitchen", "dining", "barbeque");
			case "pet", "petfriendly", "pets" -> hasAmenityToken(property, "petfriendly", "petsallowed");
			case "riverside" -> hasAmenityToken(property, "river", "ganga", "lake");
			case "corbett", "corbettwilds" -> hasAmenityToken(property, "safari", "corbett", "machan", "gypsy");
			case "groups", "groupgetaways" -> maxGuests >= 6;
			case "entirevilla" -> matchingUnits.stream().anyMatch(u -> u.getUnitType() == UnitType.ENTIRE_VILLA);
			case "pool", "privatepool" -> hasAmenityToken(property, "pool");
			case "lawn" -> hasAmenityToken(property, "lawn", "orchard", "garden");
			case "wifi" -> hasAmenityToken(property, "wifi");
			default -> hasAmenityToken(property, tag);
		};
	}

	private static boolean policyContains(PropertyEntity property, String key, String... tokens) {
		if (property.getPolicies() == null) {
			return false;
		}
		Object val = property.getPolicies().get(key);
		if (val == null) {
			return false;
		}
		String lower = String.valueOf(val).toLowerCase(Locale.ROOT);
		for (String token : tokens) {
			if (lower.contains(token)) {
				return true;
			}
		}
		return false;
	}

	private static void sortResponses(List<PublicPropertyResponse> list, String sort) {
		if (sort == null || sort.isBlank() || "recommended".equalsIgnoreCase(sort.trim())) {
			return;
		}
		switch (sort.trim()) {
			case "priceAsc" -> list.sort(Comparator.comparing(
					p -> p.stayTotal() != null ? p.stayTotal() : p.startingNightlyPrice(),
					Comparator.nullsLast(BigDecimal::compareTo)));
			case "priceDesc" -> list.sort(Comparator.comparing(
					(PublicPropertyResponse p) -> p.stayTotal() != null ? p.stayTotal() : p.startingNightlyPrice(),
					Comparator.nullsLast(BigDecimal::compareTo)).reversed());
			case "capacity" -> list.sort(Comparator.comparingInt(PublicPropertyResponse::maxGuests).reversed());
			default -> {
			}
		}
	}
}
