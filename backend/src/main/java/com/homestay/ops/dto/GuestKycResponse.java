package com.homestay.ops.dto;

import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.entity.GuestKycEntity;
import java.time.Instant;
import java.util.UUID;

public record GuestKycResponse(
		UUID id,
		UUID bookingId,
		String guestName,
		GuestIdType idType,
		boolean foreignNational,
		boolean verified,
		Instant createdAt
) {
	public static GuestKycResponse from(GuestKycEntity e) {
		return new GuestKycResponse(
				e.getId(),
				e.getBookingId(),
				e.getGuestName(),
				e.getIdType(),
				e.isForeignNational(),
				e.getVerifiedAt() != null,
				e.getCreatedAt());
	}
}
