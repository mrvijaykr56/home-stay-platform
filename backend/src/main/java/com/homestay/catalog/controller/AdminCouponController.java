package com.homestay.catalog.controller;

import com.homestay.catalog.dto.ActiveToggleRequest;
import com.homestay.catalog.dto.CouponResponse;
import com.homestay.catalog.dto.CouponUpsertRequest;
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
import com.homestay.catalog.service.AdminCouponService;

@RestController
@RequestMapping("/api/v1/admin/coupons")
@PreAuthorize("hasRole('ADMIN')")
public class AdminCouponController {

	private final AdminCouponService couponService;

	public AdminCouponController(AdminCouponService couponService) {
		this.couponService = couponService;
	}

	@GetMapping
	public ResponseEntity<List<CouponResponse>> listAll() {
		return ResponseEntity.ok(couponService.listAll());
	}

	@PostMapping
	public ResponseEntity<CouponResponse> create(
			@Valid @RequestBody CouponUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(couponService.create(request, actor.userId()));
	}

	@PutMapping("/{couponId}")
	public ResponseEntity<CouponResponse> update(
			@PathVariable UUID couponId,
			@Valid @RequestBody CouponUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(couponService.update(couponId, request, actor.userId()));
	}

	@PatchMapping("/{couponId}/active")
	public ResponseEntity<CouponResponse> toggleActive(
			@PathVariable UUID couponId,
			@Valid @RequestBody ActiveToggleRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(couponService.setActive(couponId, request.active(), actor.userId()));
	}
}
