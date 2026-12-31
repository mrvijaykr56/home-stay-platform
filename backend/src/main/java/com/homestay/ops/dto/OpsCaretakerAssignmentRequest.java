package com.homestay.ops.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record OpsCaretakerAssignmentRequest(
		@NotBlank String caretakerPhone,
		@Size(max = 120) String caretakerName) {
}
