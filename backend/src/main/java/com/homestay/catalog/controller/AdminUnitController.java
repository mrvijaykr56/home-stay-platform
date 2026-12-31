package com.homestay.catalog.controller;

import com.homestay.catalog.dto.ActiveToggleRequest;
import com.homestay.catalog.dto.UnitResponse;
import com.homestay.catalog.dto.UnitUpsertRequest;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.catalog.service.AdminUnitService;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUnitController {

	private final AdminUnitService unitService;

	public AdminUnitController(AdminUnitService unitService) {
		this.unitService = unitService;
	}

	@GetMapping("/properties/{propertyId}/units")
	public ResponseEntity<List<UnitResponse>> listByProperty(@PathVariable UUID propertyId) {
		return ResponseEntity.ok(unitService.listByProperty(propertyId));
	}

	@PostMapping("/properties/{propertyId}/units")
	public ResponseEntity<UnitResponse> create(
			@PathVariable UUID propertyId,
			@Valid @RequestBody UnitUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(unitService.create(propertyId, request, actor.userId()));
	}

	@PutMapping("/units/{unitId}")
	public ResponseEntity<UnitResponse> update(
			@PathVariable UUID unitId,
			@Valid @RequestBody UnitUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(unitService.update(unitId, request, actor.userId()));
	}

	@PatchMapping("/units/{unitId}/active")
	public ResponseEntity<UnitResponse> toggleActive(
			@PathVariable UUID unitId,
			@Valid @RequestBody ActiveToggleRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(unitService.setActive(unitId, request.active(), actor.userId()));
	}
}
