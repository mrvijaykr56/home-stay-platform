package com.homestay.booking.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AdminOfflineConfirmRequest(
		@NotBlank(message = "Payment or UTR reference is required")
		@Size(min = 3, max = 120, message = "Payment reference must be between 3 and 120 characters")
		String paymentReference
) {
}
