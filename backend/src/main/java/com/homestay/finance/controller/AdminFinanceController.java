package com.homestay.finance.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.dto.Gstr8ReportResponse;
import com.homestay.finance.dto.InvoiceSummaryDto;
import com.homestay.finance.dto.PayoutLedgerEntryDto;
import com.homestay.finance.dto.SettleLedgerRequest;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.service.AdminFinanceService;

@RestController
@RequestMapping("/api/v1/admin/finance")
@PreAuthorize("hasRole('ADMIN')")
public class AdminFinanceController {

	private final AdminFinanceService adminFinanceService;

	public AdminFinanceController(AdminFinanceService adminFinanceService) {
		this.adminFinanceService = adminFinanceService;
	}

	@GetMapping("/ledger")
	public ResponseEntity<List<PayoutLedgerEntryDto>> listLedger(
			@RequestParam(required = false) String month,
			@RequestParam(required = false) SettlementStatus status) {
		return ResponseEntity.ok(adminFinanceService.listLedger(month, status));
	}

	@PatchMapping("/ledger/{ledgerId}/settle")
	public ResponseEntity<PayoutLedgerEntryDto> markSettled(
			@PathVariable UUID ledgerId,
			@Valid @RequestBody SettleLedgerRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(adminFinanceService.markSettled(ledgerId, request.settlementReference(), actor.userId()));
	}

	@GetMapping("/invoices")
	public ResponseEntity<List<InvoiceSummaryDto>> listInvoices(@RequestParam(required = false) String month) {
		return ResponseEntity.ok(adminFinanceService.listInvoices(month));
	}

	@GetMapping("/invoices/{invoiceId}/pdf")
	public ResponseEntity<byte[]> downloadInvoicePdf(@PathVariable UUID invoiceId) {
		byte[] pdf = adminFinanceService.loadInvoicePdf(invoiceId);
		return ResponseEntity.ok()
				.contentType(MediaType.APPLICATION_PDF)
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"invoice-" + invoiceId + ".pdf\"")
				.body(pdf);
	}

	@GetMapping("/gstr8")
	public ResponseEntity<?> exportGstr8(
			@RequestParam(required = false) String month,
			@RequestParam(defaultValue = "json") String format) {
		if ("csv".equalsIgnoreCase(format)) {
			String csv = adminFinanceService.exportGstr8Csv(month);
			String safeMonth = month != null && !month.isBlank() ? month.trim() : "current";
			return ResponseEntity.ok()
					.contentType(MediaType.parseMediaType("text/csv"))
					.header(HttpHeaders.CONTENT_DISPOSITION,
							"attachment; filename=\"gstr8-" + safeMonth + ".csv\"")
					.body(csv.getBytes(StandardCharsets.UTF_8));
		}
		Gstr8ReportResponse report = adminFinanceService.generateGstr8Report(month);
		return ResponseEntity.ok(report);
	}
}
