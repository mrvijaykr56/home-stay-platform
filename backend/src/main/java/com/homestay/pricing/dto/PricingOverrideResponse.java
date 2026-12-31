package com.homestay.pricing.dto;

import com.homestay.pricing.entity.PricingOverrideEntity;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record PricingOverrideResponse(
		UUID id,
		UUID unitId,
		LocalDate startDate,
		LocalDate endDate,
		BigDecimal nightlyPrice,
		int minNights,
		String label
) {
	public static PricingOverrideResponse from(PricingOverrideEntity e) {
		return new PricingOverrideResponse(
				e.getId(),
				e.getUnitId(),
				e.getOverrideDates().startInclusive(),
				e.getOverrideDates().endExclusive(),
				e.getNightlyPrice(),
				e.getMinNights(),
				e.getLabel());
	}
}
