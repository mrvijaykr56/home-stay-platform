package com.homestay.booking.controller;

import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.booking.dto.OwnerBlockResponse;
import com.homestay.booking.dto.OwnerCalendarResponse;
import com.homestay.booking.dto.OwnerDashboardResponse;
import com.homestay.common.security.AuthenticatedUser;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.booking.service.OwnerPortalService;

@RestController
@RequestMapping("/api/v1/owner")
@PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
public class OwnerPortalController {

	private final OwnerPortalService ownerPortalService;

	public OwnerPortalController(OwnerPortalService ownerPortalService) {
		this.ownerPortalService = ownerPortalService;
	}

	@GetMapping("/dashboard")
	public ResponseEntity<OwnerDashboardResponse> dashboard(@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(ownerPortalService.getDashboard(actor));
	}

	@GetMapping("/calendar")
	public ResponseEntity<OwnerCalendarResponse> calendar(
			@RequestParam UUID propertyId,
			@RequestParam(required = false) String month,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(ownerPortalService.getCalendar(propertyId, month, actor));
	}

	@PostMapping("/blocks")
	public ResponseEntity<List<OwnerBlockResponse>> createBlock(
			@Valid @RequestBody OwnerBlockRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(ownerPortalService.createOwnerBlock(request, actor));
	}

	@DeleteMapping("/blocks/{blockId}")
	public ResponseEntity<Void> deleteBlock(
			@PathVariable UUID blockId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		ownerPortalService.deleteOwnerBlock(blockId, actor);
		return ResponseEntity.noContent().build();
	}
}
