package com.homestay.booking.dto;

import com.homestay.booking.enums.BlockType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record OwnerBlockResponse(
		UUID id,
		UUID unitId,
		String unitName,
		LocalDate startDate,
		LocalDate endDate,
		BlockType blockType,
		String reason,
		Instant createdAt) {
}
