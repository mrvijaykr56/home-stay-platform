package com.homestay.common.security;

import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import jakarta.annotation.PostConstruct;
import java.util.Locale;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Fail-fast production configuration guardrails (OWASP A02:2025 / A04:2025 / A07:2025).
 */
@Component
@Profile("prod")
public class ProdSecurityValidator {

	private final AuthProperties authProperties;
	private final RazorpayProperties razorpayProperties;
	private final NotificationProperties notificationProperties;
	private final StorageProperties storageProperties;

	public ProdSecurityValidator(
			AuthProperties authProperties,
			RazorpayProperties razorpayProperties,
			NotificationProperties notificationProperties,
			StorageProperties storageProperties) {
		this.authProperties = authProperties;
		this.razorpayProperties = razorpayProperties;
		this.notificationProperties = notificationProperties;
		this.storageProperties = storageProperties;
	}

	@PostConstruct
	public void validateProdPosture() {
		if (!authProperties.isCookieSecure()) {
			throw new IllegalStateException("AUTH_COOKIE_SECURE must be true in prod profile");
		}
		String secretLower = authProperties.getJwtSecret().toLowerCase(Locale.ROOT);
		if (secretLower.contains("local-dev") || secretLower.contains("changeme")) {
			throw new IllegalStateException("JWT_SECRET must not use dev placeholder strings in prod");
		}
		if (razorpayProperties.isAllowStub()) {
			throw new IllegalStateException("RAZORPAY_ALLOW_STUB must be false in prod profile");
		}
		if (razorpayProperties.getBaseUrl() != null && !razorpayProperties.getBaseUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(razorpayProperties.getBaseUrl(), false, "app.razorpay.base-url");
		}
		if (notificationProperties.getWhatsappApiUrl() != null && !notificationProperties.getWhatsappApiUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(
					notificationProperties.getWhatsappApiUrl(), false, "app.notification.whatsapp-api-url");
		}
		if (storageProperties.getR2Endpoint() != null && !storageProperties.getR2Endpoint().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(storageProperties.getR2Endpoint(), false, "app.storage.r2-endpoint");
		}
	}
}
