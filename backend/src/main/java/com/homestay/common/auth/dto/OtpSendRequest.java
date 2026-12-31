package com.homestay.common.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record OtpSendRequest(
		@NotBlank(message = "Phone number is required")
		@Pattern(regexp = "^(\\+?[1-9]\\d{7,14}|[6-9]\\d{9})$", message = "Invalid phone number format")
		String phone
) {
}
