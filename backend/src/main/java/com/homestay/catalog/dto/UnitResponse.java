package com.homestay.catalog.dto;

import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import java.math.BigDecimal;
import java.util.UUID;

public record UnitResponse(
		UUID id,
		UUID propertyId,
		UUID parentUnitId,
		String name,
		UnitType unitType,
		int baseGuests,
		int maxGuests,
		BigDecimal weekdayPrice,
		BigDecimal weekendPrice,
		BigDecimal extraGuestPrice,
		boolean active
) {
	public static UnitResponse from(UnitEntity e) {
		return new UnitResponse(
				e.getId(),
				e.getPropertyId(),
				e.getParentUnitId(),
				e.getName(),
				e.getUnitType(),
				e.getBaseGuests(),
				e.getMaxGuests(),
				e.getWeekdayPrice(),
				e.getWeekendPrice(),
				e.getExtraGuestPrice(),
				e.isActive());
	}
}
