package com.homestay.catalog.controller;

import com.homestay.catalog.dto.PropertyAvailabilityCalendarResponse;
import com.homestay.catalog.dto.PropertyReviewsPageResponse;
import com.homestay.catalog.dto.PublicPropertyDetailResponse;
import com.homestay.catalog.dto.PublicPropertyResponse;
import com.homestay.catalog.service.PropertyAvailabilityCalendarService;
import com.homestay.catalog.service.PropertyReviewService;
import com.homestay.catalog.service.PropertySearchService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/properties")
public class PublicPropertyController {

	private final PropertySearchService searchService;
	private final PropertyAvailabilityCalendarService availabilityCalendarService;
	private final PropertyReviewService reviewService;

	public PublicPropertyController(PropertySearchService searchService) {
		this(searchService, null, null);
	}

	@Autowired
	public PublicPropertyController(
			PropertySearchService searchService,
			PropertyAvailabilityCalendarService availabilityCalendarService,
			PropertyReviewService reviewService) {
		this.searchService = searchService;
		this.availabilityCalendarService = availabilityCalendarService;
		this.reviewService = reviewService;
	}

	@GetMapping
	public ResponseEntity<Page<PublicPropertyResponse>> search(
			@RequestParam(required = false) String city,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
			@RequestParam(defaultValue = "1") int adults,
			@RequestParam(defaultValue = "0") int children,
			@RequestParam(defaultValue = "0") int pets,
			@RequestParam(required = false) Boolean pool,
			@RequestParam(required = false) Boolean petFriendly,
			@RequestParam(required = false) Boolean lawn,
			@RequestParam(required = false) Boolean wifi,
			@RequestParam(required = false) String tag,
			@RequestParam(required = false) String sort,
			@RequestParam(required = false) Integer bedrooms,
			@RequestParam(required = false) BigDecimal minPrice,
			@RequestParam(required = false) BigDecimal maxPrice,
			@RequestParam(required = false) BigDecimal minLat,
			@RequestParam(required = false) BigDecimal maxLat,
			@RequestParam(required = false) BigDecimal minLng,
			@RequestParam(required = false) BigDecimal maxLng,
			@PageableDefault(size = 20) Pageable pageable) {
		return ResponseEntity.ok(searchService.search(
				city, checkIn, checkOut, adults, children, pets, pool, petFriendly, lawn, wifi,
				tag, sort, bedrooms, minPrice, maxPrice, minLat, maxLat, minLng, maxLng, pageable));
	}

	@GetMapping("/{slug}")
	public ResponseEntity<PublicPropertyDetailResponse> getBySlug(
			@PathVariable String slug,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
			@RequestParam(defaultValue = "1") int adults,
			@RequestParam(defaultValue = "0") int children) {
		return ResponseEntity.ok(searchService.getPublishedDetail(slug, checkIn, checkOut, adults, children));
	}

	@GetMapping("/{slug}/availability-calendar")
	public ResponseEntity<PropertyAvailabilityCalendarResponse> getAvailabilityCalendar(
			@PathVariable String slug,
			@RequestParam(required = false) UUID unitId,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) Integer days) {
		return ResponseEntity.ok(availabilityCalendarService.getCalendar(slug, unitId, from, days));
	}

	@GetMapping("/{slug}/reviews")
	public ResponseEntity<PropertyReviewsPageResponse> getReviews(@PathVariable String slug) {
		return ResponseEntity.ok(reviewService.getReviewsForProperty(slug));
	}
}
