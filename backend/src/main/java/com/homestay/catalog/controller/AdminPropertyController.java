package com.homestay.catalog.controller;

import com.homestay.catalog.dto.PropertyPublishRequest;
import com.homestay.catalog.dto.PropertyResponse;
import com.homestay.catalog.dto.PropertyUpsertRequest;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.catalog.service.AdminPropertyService;

@RestController
@RequestMapping("/api/v1/admin/properties")
@PreAuthorize("hasRole('ADMIN')")
public class AdminPropertyController {

	private final AdminPropertyService propertyService;

	public AdminPropertyController(AdminPropertyService propertyService) {
		this.propertyService = propertyService;
	}

	@GetMapping
	public ResponseEntity<Page<PropertyResponse>> list(@PageableDefault(size = 20) Pageable pageable) {
		return ResponseEntity.ok(propertyService.listAll(pageable));
	}

	@GetMapping("/{propertyId}")
	public ResponseEntity<PropertyResponse> get(@PathVariable UUID propertyId) {
		return ResponseEntity.ok(propertyService.getById(propertyId));
	}

	@PostMapping
	public ResponseEntity<PropertyResponse> create(
			@Valid @RequestBody PropertyUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(propertyService.create(request, actor.userId()));
	}

	@PutMapping("/{propertyId}")
	public ResponseEntity<PropertyResponse> update(
			@PathVariable UUID propertyId,
			@Valid @RequestBody PropertyUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(propertyService.update(propertyId, request, actor.userId()));
	}

	@PatchMapping("/{propertyId}/publish")
	public ResponseEntity<PropertyResponse> publish(
			@PathVariable UUID propertyId,
			@Valid @RequestBody PropertyPublishRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(propertyService.setPublished(propertyId, request.published(), actor.userId()));
	}

	@PostMapping("/{propertyId}/caretakers/{caretakerId}")
	public ResponseEntity<Void> assignCaretaker(
			@PathVariable UUID propertyId,
			@PathVariable UUID caretakerId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		propertyService.assignCaretaker(propertyId, caretakerId, actor.userId());
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/{propertyId}/caretakers/{caretakerId}")
	public ResponseEntity<Void> unassignCaretaker(
			@PathVariable UUID propertyId,
			@PathVariable UUID caretakerId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		propertyService.unassignCaretaker(propertyId, caretakerId, actor.userId());
		return ResponseEntity.noContent().build();
	}
}
