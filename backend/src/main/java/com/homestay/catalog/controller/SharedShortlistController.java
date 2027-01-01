package com.homestay.catalog.controller;

import com.homestay.catalog.dto.ShortlistCreateRequest;
import com.homestay.catalog.dto.ShortlistResponse;
import com.homestay.catalog.dto.ShortlistVoteRequest;
import com.homestay.catalog.service.SharedShortlistService;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/shortlists")
public class SharedShortlistController {

	private final SharedShortlistService shortlistService;

	public SharedShortlistController(SharedShortlistService shortlistService) {
		this.shortlistService = shortlistService;
	}

	@PostMapping
	public ResponseEntity<ShortlistResponse> create(
			@Valid @RequestBody ShortlistCreateRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		ShortlistResponse created = shortlistService.create(
				request, actor != null ? actor.userId() : null);
		return ResponseEntity.status(HttpStatus.CREATED).body(created);
	}

	@GetMapping("/{token}")
	public ResponseEntity<ShortlistResponse> getByToken(@PathVariable String token) {
		return ResponseEntity.ok(shortlistService.getByToken(token));
	}

	@PostMapping("/{token}/vote")
	public ResponseEntity<ShortlistResponse> vote(
			@PathVariable String token,
			@Valid @RequestBody ShortlistVoteRequest request) {
		return ResponseEntity.ok(shortlistService.vote(token, request));
	}
}
