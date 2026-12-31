package com.homestay.ops.dto;

import java.time.Instant;
import java.util.UUID;

public record OpsCaretakerAssignmentResponse(
		UUID propertyId,
		UUID caretakerId,
		String fullName,
		String phone,
		Instant assignedAt) {
}
