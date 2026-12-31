package com.homestay.finance.dto;

import com.homestay.finance.enums.InvoiceType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record InvoiceSummaryDto(
		UUID id,
		UUID bookingId,
		String bookingCode,
		String invoiceNumber,
		InvoiceType invoiceType,
		String financialYear,
		BigDecimal taxableAmount,
		BigDecimal gstAmount,
		BigDecimal totalAmount,
		Instant issuedAt) {
}
