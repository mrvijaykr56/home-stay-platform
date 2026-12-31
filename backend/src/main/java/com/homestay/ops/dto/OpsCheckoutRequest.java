package com.homestay.ops.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record OpsCheckoutRequest(
		boolean roomCleaned,
		boolean poolChecked,
		boolean keysReturned,
		@Min(0) int linenCount,
		boolean damageReported,
		@Size(max = 500) String damageNotes) {
}
