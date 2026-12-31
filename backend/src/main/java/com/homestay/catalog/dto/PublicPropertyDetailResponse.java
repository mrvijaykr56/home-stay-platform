package com.homestay.catalog.dto;

import java.util.List;
import java.util.UUID;

public record PublicPropertyDetailResponse(
		PublicPropertyResponse property,
		List<UnitResponse> units,
		List<PublicPropertyMediaResponse> media,
		List<MealPlanResponse> mealPlans,
		List<UUID> availableUnitIds
) {
}
