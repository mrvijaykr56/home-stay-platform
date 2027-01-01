package com.homestay.common.security;

import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BootstrapAdminProperties;
import com.homestay.common.config.CorsProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.PaymentsProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import jakarta.annotation.PostConstruct;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Fail-fast production configuration guardrails (OWASP A02:2025 / A04:2025 / A07:2025).
 */
@Component
@Profile("prod")
public class ProdSecurityValidator {

	private static final List<String> FORBIDDEN_PLACEHOLDERS = List.of(
			"local-dev",
			"changeme",
			"replace-with",
			"dev-secret",
			"test-secret",
			"dev-webhook");

	private final AuthProperties authProperties;
	private final RazorpayProperties razorpayProperties;
	private final NotificationProperties notificationProperties;
	private final StorageProperties storageProperties;
	private final CorsProperties corsProperties;
	private final BootstrapAdminProperties bootstrapAdminProperties;
	private final PaymentsProperties paymentsProperties;
	private final boolean requireLiveIntegrations;
	private final boolean requireOtpDeliveryChannel;

	public ProdSecurityValidator(
			AuthProperties authProperties,
			RazorpayProperties razorpayProperties,
			NotificationProperties notificationProperties,
			StorageProperties storageProperties) {
		this(authProperties, razorpayProperties, notificationProperties, storageProperties,
				null, null, new PaymentsProperties(), false, false);
	}

	public ProdSecurityValidator(
			AuthProperties authProperties,
			RazorpayProperties razorpayProperties,
			NotificationProperties notificationProperties,
			StorageProperties storageProperties,
			CorsProperties corsProperties,
			BootstrapAdminProperties bootstrapAdminProperties,
			boolean requireLiveIntegrations) {
		this(authProperties, razorpayProperties, notificationProperties, storageProperties,
				corsProperties, bootstrapAdminProperties, new PaymentsProperties(),
				requireLiveIntegrations, requireLiveIntegrations);
	}

	@Autowired
	public ProdSecurityValidator(
			AuthProperties authProperties,
			RazorpayProperties razorpayProperties,
			NotificationProperties notificationProperties,
			StorageProperties storageProperties,
			CorsProperties corsProperties,
			BootstrapAdminProperties bootstrapAdminProperties,
			PaymentsProperties paymentsProperties,
			@Value("${app.prod.require-live-integrations:true}") boolean requireLiveIntegrations,
			@Value("${app.prod.require-otp-delivery-channel:true}") boolean requireOtpDeliveryChannel) {
		this.authProperties = authProperties;
		this.razorpayProperties = razorpayProperties;
		this.notificationProperties = notificationProperties;
		this.storageProperties = storageProperties;
		this.corsProperties = corsProperties;
		this.bootstrapAdminProperties = bootstrapAdminProperties;
		this.paymentsProperties = paymentsProperties != null ? paymentsProperties : new PaymentsProperties();
		this.requireLiveIntegrations = requireLiveIntegrations;
		this.requireOtpDeliveryChannel = requireOtpDeliveryChannel;
	}

	@PostConstruct
	public void validateProdPosture() {
		if (!authProperties.isCookieSecure()) {
			throw new IllegalStateException("AUTH_COOKIE_SECURE must be true in prod profile");
		}
		String jwtSecret = authProperties.getJwtSecret() == null ? "" : authProperties.getJwtSecret();
		if (jwtSecret.getBytes(StandardCharsets.UTF_8).length < 32) {
			throw new IllegalStateException("JWT_SECRET must be at least 32 UTF-8 bytes in prod profile");
		}
		rejectPlaceholder(jwtSecret, "JWT_SECRET");
		if (razorpayProperties.isAllowStub()) {
			throw new IllegalStateException("RAZORPAY_ALLOW_STUB must be false in prod profile");
		}
		if (corsProperties != null) {
			List<String> origins = corsProperties.getAllowedOrigins();
			if (origins == null || origins.isEmpty()) {
				throw new IllegalStateException("CORS_ALLOWED_ORIGINS must not be empty in prod profile");
			}
			for (String origin : origins) {
				if (origin == null || origin.isBlank() || origin.contains("*")) {
					throw new IllegalStateException("CORS_ALLOWED_ORIGINS must not contain blank or wildcard origins in prod");
				}
			}
		}
		if (bootstrapAdminProperties != null && bootstrapAdminProperties.isEnabled()
				&& bootstrapAdminProperties.getPassword().length() < 12) {
			throw new IllegalStateException("BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters when enabled in prod");
		}
		if (razorpayProperties.getBaseUrl() != null && !razorpayProperties.getBaseUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(razorpayProperties.getBaseUrl(), false, "app.razorpay.base-url");
		}
		if (notificationProperties.getWhatsappApiUrl() != null && !notificationProperties.getWhatsappApiUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(
					notificationProperties.getWhatsappApiUrl(), false, "app.notification.whatsapp-api-url");
		}
		if (notificationProperties.getOtpWebhookUrl() != null && !notificationProperties.getOtpWebhookUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(
					notificationProperties.getOtpWebhookUrl(), false, "app.notification.otp-webhook-url");
		}
		if (notificationProperties.getEmailApiUrl() != null && !notificationProperties.getEmailApiUrl().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(
					notificationProperties.getEmailApiUrl(), false, "app.notification.email-api-url");
		}
		if (storageProperties.getR2Endpoint() != null && !storageProperties.getR2Endpoint().isBlank()) {
			OutboundUrlValidator.validateExternalUrl(storageProperties.getR2Endpoint(), false, "app.storage.r2-endpoint");
		}

		if (requireLiveIntegrations) {
			if (!storageProperties.isR2Configured()) {
				throw new IllegalStateException("Cloudflare R2 credentials (R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) are required in prod");
			}
			OutboundUrlValidator.validateExternalUrl(
					storageProperties.getPublicMediaCdnBaseUrl(), false, "app.storage.public-media-cdn-base-url");
			if (paymentsProperties.isOnlineEnabled()) {
				if (!razorpayProperties.isLiveConfigured()) {
					throw new IllegalStateException("RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required in prod");
				}
				rejectPlaceholder(razorpayProperties.getWebhookSecret(), "RAZORPAY_WEBHOOK_SECRET");
			}
			if (requireOtpDeliveryChannel
					&& !notificationProperties.hasWhatsappConfigured()
					&& !notificationProperties.hasOtpWebhookConfigured()) {
				throw new IllegalStateException(
						"Live OTP delivery channel (WHATSAPP_API_URL+WHATSAPP_API_TOKEN or OTP_SMS_API_URL+OTP_SMS_API_TOKEN) is required in prod");
			}
		}
	}

	private static void rejectPlaceholder(String value, String name) {
		String lower = value.toLowerCase(Locale.ROOT);
		for (String forbidden : FORBIDDEN_PLACEHOLDERS) {
			if (lower.contains(forbidden)) {
				throw new IllegalStateException(name + " must not use placeholder strings in prod");
			}
		}
	}
}
