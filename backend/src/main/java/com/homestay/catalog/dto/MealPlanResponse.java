package com.homestay.catalog.dto;

import com.homestay.catalog.entity.MealPlanEntity;
import java.math.BigDecimal;
import java.util.UUID;

public record MealPlanResponse(
		UUID id,
		UUID propertyId,
		String name,
		BigDecimal vegAdultPrice,
		BigDecimal nonVegAdultPrice,
		BigDecimal jainAdultPrice,
		BigDecimal childPrice,
		boolean active
) {
	public static MealPlanResponse from(MealPlanEntity e) {
		return new MealPlanResponse(
				e.getId(),
				e.getPropertyId(),
				e.getName(),
				e.getVegAdultPrice(),
				e.getNonVegAdultPrice(),
				e.getJainAdultPrice(),
				e.getChildPrice(),
				e.isActive());
	}
}
