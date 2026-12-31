package com.homestay.finance.dto;

import com.homestay.finance.enums.LedgerEntryType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record Gstr8RowDto(
		UUID propertyId,
		String propertyName,
		String ownerName,
		String ownerGstin,
		String bookingCode,
		LocalDate supplyDate,
		LedgerEntryType entryType,
		BigDecimal netTaxableValue,
		BigDecimal igstTcsAmount,
		BigDecimal cgstTcsAmount,
		BigDecimal sgstTcsAmount,
		BigDecimal totalTcsAmount) {
}
