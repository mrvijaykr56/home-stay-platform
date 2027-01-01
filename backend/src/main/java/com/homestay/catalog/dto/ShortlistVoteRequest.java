package com.homestay.catalog.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record ShortlistVoteRequest(
		@NotNull UUID propertyId
) {
}
