package com.homestay.finance.dto;

import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.enums.SettlementStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PayoutLedgerEntryDto(
		UUID id,
		UUID bookingId,
		String bookingCode,
		UUID ownerId,
		String ownerName,
		String propertyName,
		String propertyGstin,
		LedgerEntryType entryType,
		BigDecimal grossTariff,
		BigDecimal mealRevenue,
		BigDecimal platformCommission,
		BigDecimal gstOnCommission,
		BigDecimal tcsDeducted,
		BigDecimal netOwnerPayout,
		SettlementStatus settlementStatus,
		String settlementReference,
		Instant settledAt,
		Instant createdAt) {
}
