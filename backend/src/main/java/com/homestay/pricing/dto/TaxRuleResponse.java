package com.homestay.pricing.dto;

import com.homestay.pricing.entity.TaxRuleEntity;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record TaxRuleResponse(
		UUID id,
		BigDecimal minNightlyTariff,
		BigDecimal maxNightlyTariff,
		BigDecimal gstPct,
		LocalDate effectiveFrom,
		LocalDate effectiveTo,
		String description
) {
	public static TaxRuleResponse from(TaxRuleEntity e) {
		return new TaxRuleResponse(
				e.getId(),
				e.getMinNightlyTariff(),
				e.getMaxNightlyTariff(),
				e.getGstPct(),
				e.getEffectiveFrom(),
				e.getEffectiveTo(),
				e.getDescription());
	}
}
