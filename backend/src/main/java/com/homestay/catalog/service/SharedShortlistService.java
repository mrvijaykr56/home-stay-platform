package com.homestay.catalog.service;

import com.homestay.catalog.dto.PublicPropertyResponse;
import com.homestay.catalog.dto.ShortlistCreateRequest;
import com.homestay.catalog.dto.ShortlistResponse;
import com.homestay.catalog.dto.ShortlistVoteRequest;
import com.homestay.catalog.entity.SharedShortlistEntity;
import com.homestay.catalog.repository.SharedShortlistRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Persists and manages shareable family/group villa shortlists with per-property voting.
 */
@Service
public class SharedShortlistService {

	private static final String TOKEN_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
	private static final SecureRandom RANDOM = new SecureRandom();

	private final SharedShortlistRepository shortlistRepository;
	private final PropertySearchService searchService;

	public SharedShortlistService(
			SharedShortlistRepository shortlistRepository,
			PropertySearchService searchService) {
		this.shortlistRepository = shortlistRepository;
		this.searchService = searchService;
	}

	@Transactional
	public ShortlistResponse create(ShortlistCreateRequest req, UUID actorUserId) {
		if ((req.checkIn() == null) != (req.checkOut() == null)) {
			throw new BadRequestException("INVALID_STAY_DATES", "Both checkIn and checkOut must be supplied together");
		}
		if (req.checkIn() != null && !req.checkOut().isAfter(req.checkIn())) {
			throw new BadRequestException("INVALID_STAY_DATES", "checkOut must be after checkIn");
		}

		Set<UUID> distinctIds = new LinkedHashSet<>(req.propertyIds());
		List<PublicPropertyResponse> properties = searchService.getPublishedSummariesByIds(
				distinctIds, req.checkIn(), req.checkOut(), req.adults(), req.children());
		if (properties.isEmpty()) {
			throw new BadRequestException("NO_PUBLISHED_PROPERTIES", "No published estates found for shortlist");
		}

		List<String> storedIds = properties.stream().map(p -> p.id().toString()).toList();
		Map<String, Integer> initialVotes = new LinkedHashMap<>();
		for (String id : storedIds) {
			initialVotes.put(id, 0);
		}

		SharedShortlistEntity entity = new SharedShortlistEntity();
		entity.setShareToken(generateToken());
		entity.setTitle(req.title() != null && !req.title().isBlank()
				? req.title().trim()
				: "Uttarakhand Group Shortlist");
		entity.setCheckIn(req.checkIn());
		entity.setCheckOut(req.checkOut());
		entity.setAdults(req.adults());
		entity.setChildren(req.children());
		entity.setPropertyIds(new ArrayList<>(storedIds));
		entity.setVotes(initialVotes);
		entity.setCreatedByUserId(actorUserId);

		SharedShortlistEntity saved = shortlistRepository.save(entity);
		return toResponse(saved, properties);
	}

	@Transactional(readOnly = true)
	public ShortlistResponse getByToken(String token) {
		SharedShortlistEntity entity = shortlistRepository.findByShareToken(normalizeToken(token))
				.orElseThrow(() -> new ResourceNotFoundException("SHORTLIST_NOT_FOUND", "Shared shortlist not found"));
		return hydrateResponse(entity);
	}

	@Transactional
	public ShortlistResponse vote(String token, ShortlistVoteRequest req) {
		SharedShortlistEntity entity = shortlistRepository.findByShareTokenForUpdate(normalizeToken(token))
				.orElseThrow(() -> new ResourceNotFoundException("SHORTLIST_NOT_FOUND", "Shared shortlist not found"));
		String targetId = req.propertyId().toString();
		if (!entity.getPropertyIds().contains(targetId)) {
			throw new BadRequestException("PROPERTY_NOT_IN_SHORTLIST", "Property is not in this shortlist");
		}
		Map<String, Integer> votes = new LinkedHashMap<>(entity.getVotes() != null ? entity.getVotes() : Map.of());
		votes.merge(targetId, 1, Integer::sum);
		entity.setVotes(votes);
		SharedShortlistEntity saved = shortlistRepository.save(entity);
		return hydrateResponse(saved);
	}

	private ShortlistResponse hydrateResponse(SharedShortlistEntity entity) {
		List<UUID> uuids = entity.getPropertyIds().stream().map(UUID::fromString).toList();
		List<PublicPropertyResponse> properties = searchService.getPublishedSummariesByIds(
				uuids, entity.getCheckIn(), entity.getCheckOut(), entity.getAdults(), entity.getChildren());
		return toResponse(entity, properties);
	}

	private static ShortlistResponse toResponse(SharedShortlistEntity entity, List<PublicPropertyResponse> properties) {
		return new ShortlistResponse(
				entity.getShareToken(),
				entity.getTitle(),
				entity.getCheckIn(),
				entity.getCheckOut(),
				entity.getAdults(),
				entity.getChildren(),
				properties,
				entity.getVotes() != null ? entity.getVotes() : Map.of(),
				entity.getCreatedAt());
	}

	private static String normalizeToken(String token) {
		if (token == null || token.isBlank()) {
			throw new ResourceNotFoundException("SHORTLIST_NOT_FOUND", "Shared shortlist not found");
		}
		return token.trim();
	}

	private String generateToken() {
		for (int attempt = 0; attempt < 5; attempt++) {
			StringBuilder sb = new StringBuilder(12);
			for (int i = 0; i < 12; i++) {
				sb.append(TOKEN_CHARS.charAt(RANDOM.nextInt(TOKEN_CHARS.length())));
			}
			String candidate = sb.toString();
			if (shortlistRepository.findByShareToken(candidate).isEmpty()) {
				return candidate;
			}
		}
		return UUID.randomUUID().toString().replace("-", "").substring(0, 16);
	}
}
