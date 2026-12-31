package com.homestay.catalog.controller;

import com.homestay.catalog.dto.ActiveToggleRequest;
import com.homestay.catalog.dto.MealPlanResponse;
import com.homestay.catalog.dto.MealPlanUpsertRequest;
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
import com.homestay.catalog.service.AdminMealPlanService;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminMealPlanController {

	private final AdminMealPlanService mealPlanService;

	public AdminMealPlanController(AdminMealPlanService mealPlanService) {
		this.mealPlanService = mealPlanService;
	}

	@GetMapping("/properties/{propertyId}/meal-plans")
	public ResponseEntity<List<MealPlanResponse>> listByProperty(@PathVariable UUID propertyId) {
		return ResponseEntity.ok(mealPlanService.listByProperty(propertyId));
	}

	@PostMapping("/properties/{propertyId}/meal-plans")
	public ResponseEntity<MealPlanResponse> create(
			@PathVariable UUID propertyId,
			@Valid @RequestBody MealPlanUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(mealPlanService.create(propertyId, request, actor.userId()));
	}

	@PutMapping("/meal-plans/{mealPlanId}")
	public ResponseEntity<MealPlanResponse> update(
			@PathVariable UUID mealPlanId,
			@Valid @RequestBody MealPlanUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(mealPlanService.update(mealPlanId, request, actor.userId()));
	}

	@PatchMapping("/meal-plans/{mealPlanId}/active")
	public ResponseEntity<MealPlanResponse> toggleActive(
			@PathVariable UUID mealPlanId,
			@Valid @RequestBody ActiveToggleRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(mealPlanService.setActive(mealPlanId, request.active(), actor.userId()));
	}
}
