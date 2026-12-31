package com.homestay.pricing.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.pricing.dto.TaxRuleResponse;
import com.homestay.pricing.dto.TaxRuleUpsertRequest;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.pricing.service.AdminTaxRuleService;

@RestController
@RequestMapping("/api/v1/admin/tax-rules")
@PreAuthorize("hasRole('ADMIN')")
public class AdminTaxRuleController {

	private final AdminTaxRuleService taxRuleService;

	public AdminTaxRuleController(AdminTaxRuleService taxRuleService) {
		this.taxRuleService = taxRuleService;
	}

	@GetMapping
	public ResponseEntity<List<TaxRuleResponse>> listAll() {
		return ResponseEntity.ok(taxRuleService.listAll());
	}

	@PostMapping
	public ResponseEntity<TaxRuleResponse> create(
			@Valid @RequestBody TaxRuleUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(taxRuleService.create(request, actor.userId()));
	}

	@PutMapping("/{taxRuleId}")
	public ResponseEntity<TaxRuleResponse> update(
			@PathVariable UUID taxRuleId,
			@Valid @RequestBody TaxRuleUpsertRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(taxRuleService.update(taxRuleId, request, actor.userId()));
	}

	@DeleteMapping("/{taxRuleId}")
	public ResponseEntity<Void> delete(
			@PathVariable UUID taxRuleId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		taxRuleService.delete(taxRuleId, actor.userId());
		return ResponseEntity.noContent().build();
	}
}
