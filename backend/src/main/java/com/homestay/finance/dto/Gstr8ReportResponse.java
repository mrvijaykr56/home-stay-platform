package com.homestay.finance.dto;

import java.math.BigDecimal;
import java.util.List;

public record Gstr8ReportResponse(
		String month,
		BigDecimal totalTaxableSupplies,
		BigDecimal totalIgstTcs,
		BigDecimal totalCgstTcs,
		BigDecimal totalSgstTcs,
		BigDecimal totalTcsDeducted,
		List<Gstr8RowDto> rows) {
}
