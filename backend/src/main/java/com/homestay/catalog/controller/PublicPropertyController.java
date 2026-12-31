package com.homestay.catalog.controller;

import com.homestay.catalog.dto.PublicPropertyDetailResponse;
import com.homestay.catalog.dto.PublicPropertyResponse;
import com.homestay.catalog.service.PropertySearchService;
import java.math.BigDecimal;
import java.time.LocalDate;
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

	public PublicPropertyController(PropertySearchService searchService) {
		this.searchService = searchService;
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
			@PageableDefault(size = 20) Pageable pageable) {
		return ResponseEntity.ok(searchService.search(
				city, checkIn, checkOut, adults, children, pets, pool, petFriendly, lawn, wifi,
				tag, sort, bedrooms, minPrice, maxPrice, pageable));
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
}
