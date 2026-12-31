package com.homestay.common.auth.dto;

import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRole;
import java.util.UUID;

public record UserSummaryDto(
		UUID id,
		String fullName,
		String email,
		String phone,
		UserRole role
) {
	public static UserSummaryDto from(UserEntity entity) {
		return new UserSummaryDto(
				entity.getId(),
				entity.getFullName(),
				entity.getEmail(),
				entity.getPhone(),
				entity.getRole());
	}
}
