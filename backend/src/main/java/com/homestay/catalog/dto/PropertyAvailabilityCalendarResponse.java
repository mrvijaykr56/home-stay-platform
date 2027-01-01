package com.homestay.catalog.dto;

import com.homestay.catalog.enums.UnitType;
import java.util.List;
import java.util.UUID;

public record PropertyAvailabilityCalendarResponse(
		UUID unitId,
		String unitName,
		UnitType unitType,
		String currency,
		List<AvailabilityDayResponse> days
) {
}
