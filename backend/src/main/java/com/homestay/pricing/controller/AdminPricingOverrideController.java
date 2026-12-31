package com.homestay.pricing.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.pricing.dto.PricingOverrideResponse;
import com.homestay.pricing.dto.PricingOverrideUpsertRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.pricing.service.AdminPricingOverrideService;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminPricingOverrideController {

	private final AdminPricingOverrideService overrideService;

	public AdminPricingOverrideController(AdminPricingOverrideService overrideService) {
		this.overrideService = overrideService;
	}

	@GetMapping("/units/{unitId}/pricing-overrides")
	public ResponseEntity<List<PricingOverrideResponse>> listByUnit(@PathVariable UUID unitId) {
		return ResponseEntity.ok(overrideService.listByUnit(unitId));
	}

	@PostMapping("/units/{unitId}/pricing-overrides")
	public ResponseEntity<PricingOverrideResponse> create(
			@PathVariable UUID unitId,
			@Valid @RequestBody PricingOverrideUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(overrideService.create(unitId, request, actor.userId()));
	}

	@DeleteMapping("/pricing-overrides/{overrideId}")
	public ResponseEntity<Void> delete(
			@PathVariable UUID overrideId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		overrideService.delete(overrideId, actor.userId());
		return ResponseEntity.noContent().build();
	}
}
