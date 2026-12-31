package com.homestay.common.security;

import com.homestay.common.auth.UserRole;
import java.util.UUID;

public record AuthenticatedUser(
		UUID userId,
		UserRole role,
		String phone,
		String email
) {
}
