package com.homestay.catalog.dto;

public record PublicStorefrontConfigResponse(
		boolean onlinePaymentsEnabled,
		String conciergeWhatsappNumber
) {
}
