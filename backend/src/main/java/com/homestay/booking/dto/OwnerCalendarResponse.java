package com.homestay.booking.dto;

import com.homestay.catalog.dto.UnitResponse;
import java.util.List;
import java.util.UUID;

public record OwnerCalendarResponse(
		UUID propertyId,
		String propertyName,
		String month,
		List<UnitResponse> units,
		List<OwnerBlockResponse> blocks,
		List<OwnerDashboardResponse.OwnerBookingSummary> bookings) {
}
