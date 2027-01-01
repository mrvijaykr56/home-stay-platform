package com.homestay.catalog.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record ShortlistCreateRequest(
		@Size(max = 120) String title,
		LocalDate checkIn,
		LocalDate checkOut,
		@Min(1) @Max(50) int adults,
		@Min(0) @Max(50) int children,
		@NotEmpty @Size(max = 20) List<UUID> propertyIds
) {
}
