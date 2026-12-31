package com.homestay.ops.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.ops.dto.OpsCaretakerAssignmentRequest;
import com.homestay.ops.dto.OpsCaretakerAssignmentResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.ops.service.OpsService;

@RestController
@RequestMapping("/api/v1/admin/properties/{propertyId}/caretakers")
@PreAuthorize("hasRole('ADMIN')")
public class AdminCaretakerController {

	private final OpsService opsService;

	public AdminCaretakerController(OpsService opsService) {
		this.opsService = opsService;
	}

	@GetMapping
	public ResponseEntity<List<OpsCaretakerAssignmentResponse>> list(@PathVariable UUID propertyId) {
		return ResponseEntity.ok(opsService.listCaretakers(propertyId));
	}

	@PostMapping
	public ResponseEntity<OpsCaretakerAssignmentResponse> assign(
			@PathVariable UUID propertyId,
			@Valid @RequestBody OpsCaretakerAssignmentRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(opsService.assignCaretaker(propertyId, request, actor.userId()));
	}
}
