package com.homestay.finance.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.dto.OwnerPayoutSummaryResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.finance.service.OwnerPayoutService;

@RestController
@RequestMapping("/api/v1/owner/payouts")
@PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
public class OwnerPayoutController {

	private final OwnerPayoutService ownerPayoutService;

	public OwnerPayoutController(OwnerPayoutService ownerPayoutService) {
		this.ownerPayoutService = ownerPayoutService;
	}

	@GetMapping
	public ResponseEntity<OwnerPayoutSummaryResponse> listPayouts(
			@RequestParam(required = false) UUID ownerId,
			@RequestParam(required = false) String month,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(ownerPayoutService.getOwnerPayouts(ownerId, month, actor));
	}

	@GetMapping("/export")
	public ResponseEntity<byte[]> exportCsv(
			@RequestParam(required = false) UUID ownerId,
			@RequestParam(required = false) String month,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		String csv = ownerPayoutService.exportCsv(ownerId, month, actor);
		String filename = "owner-payouts-" + (month != null && !month.isBlank() ? month.trim() : "all") + ".csv";
		return ResponseEntity.ok()
				.contentType(MediaType.parseMediaType("text/csv"))
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
				.body(csv.getBytes(StandardCharsets.UTF_8));
	}

	@GetMapping("/export-pdf")
	public ResponseEntity<byte[]> exportPdf(
			@RequestParam(required = false) UUID ownerId,
			@RequestParam(required = false) String month,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		byte[] pdf = ownerPayoutService.exportPdf(ownerId, month, actor);
		String filename = "owner-payouts-" + (month != null && !month.isBlank() ? month.trim() : "all") + ".pdf";
		return ResponseEntity.ok()
				.contentType(MediaType.APPLICATION_PDF)
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
				.body(pdf);
	}
}
