package com.homestay.booking.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record OwnerBlockRequest(
		@NotNull UUID unitId,
		@NotNull LocalDate startDate,
		@NotNull LocalDate endDate,
		@Size(max = 200) String reason) {
}
