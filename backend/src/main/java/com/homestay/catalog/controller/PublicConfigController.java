package com.homestay.catalog.controller;

import com.homestay.catalog.dto.PublicStorefrontConfigResponse;
import com.homestay.common.config.PaymentsProperties;
import com.homestay.common.config.PlatformProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/public")
public class PublicConfigController {

	private final PaymentsProperties paymentsProperties;
	private final PlatformProperties platformProperties;

	public PublicConfigController(
			PaymentsProperties paymentsProperties,
			PlatformProperties platformProperties) {
		this.paymentsProperties = paymentsProperties;
		this.platformProperties = platformProperties;
	}

	@GetMapping("/config")
	public ResponseEntity<PublicStorefrontConfigResponse> getConfig() {
		return ResponseEntity.ok(new PublicStorefrontConfigResponse(
				paymentsProperties.isOnlineEnabled(),
				platformProperties.normalizedWhatsappDigits()));
	}
}
