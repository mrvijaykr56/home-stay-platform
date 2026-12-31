package com.homestay.common.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record OtpVerifyRequest(
		@NotBlank(message = "Phone number is required")
		@Pattern(regexp = "^(\\+?[1-9]\\d{7,14}|[6-9]\\d{9})$", message = "Invalid phone number format")
		String phone,

		@NotBlank(message = "OTP code is required")
		@Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits")
		String otp
) {
}
