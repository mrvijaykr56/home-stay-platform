package com.homestay.ops.dto;

import java.time.Instant;
import java.util.UUID;

public record OpsInspectionPhotoResponse(
		UUID photoId,
		String bookingCode,
		String objectKey,
		Instant uploadedAt) {
}
