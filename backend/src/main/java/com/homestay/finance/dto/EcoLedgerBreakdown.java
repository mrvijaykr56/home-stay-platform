package com.homestay.finance.dto;

import java.math.BigDecimal;

public record EcoLedgerBreakdown(
		BigDecimal grossTariff,
		BigDecimal mealRevenue,
		BigDecimal platformCommission,
		BigDecimal gstOnCommission,
		BigDecimal tcsDeducted,
		BigDecimal netOwnerPayout
) {
}
