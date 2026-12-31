package com.homestay.finance.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record OwnerPayoutSummaryResponse(
		UUID ownerId,
		String month,
		BigDecimal totalGrossTariff,
		BigDecimal totalMealRevenue,
		BigDecimal totalCommission,
		BigDecimal totalGstOnCommission,
		BigDecimal totalTcsDeducted,
		BigDecimal totalNetPayout,
		BigDecimal settledPayout,
		BigDecimal pendingPayout,
		List<PayoutLedgerEntryDto> entries) {
}
