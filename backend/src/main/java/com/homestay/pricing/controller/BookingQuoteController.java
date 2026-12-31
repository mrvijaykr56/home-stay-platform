package com.homestay.pricing.controller;

import com.homestay.pricing.dto.BookingQuoteRequest;
import com.homestay.pricing.dto.BookingQuoteResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.pricing.service.PricingService;

@RestController
@RequestMapping("/api/v1/bookings")
public class BookingQuoteController {

	private final PricingService pricingService;

	public BookingQuoteController(PricingService pricingService) {
		this.pricingService = pricingService;
	}

	@PostMapping("/quote")
	public ResponseEntity<BookingQuoteResponse> quote(@Valid @RequestBody BookingQuoteRequest request) {
		return ResponseEntity.ok(pricingService.calculatePublicQuote(request));
	}
}
