package com.homestay.common.auth;

import com.homestay.common.config.NotificationProperties;
import com.homestay.common.security.OutboundUrlValidator;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Production and integration-safe OTP adapter that dispatches via an SMS/OTP webhook or
 * Meta WhatsApp Cloud API when configured, while never logging plaintext OTP codes.
 */
@Component
@Profile("!dev")
@ConditionalOnMissingBean(value = OtpDeliveryAdapter.class, ignored = ExternalOtpDeliveryAdapter.class)
public class ExternalOtpDeliveryAdapter implements OtpDeliveryAdapter {

	private static final Logger log = LoggerFactory.getLogger(ExternalOtpDeliveryAdapter.class);

	private final NotificationProperties properties;
	private final RestClient restClient;
	private final boolean allowLocalTestLoopback;

	public ExternalOtpDeliveryAdapter(NotificationProperties properties) {
		this(properties, null);
	}

	@Autowired
	public ExternalOtpDeliveryAdapter(NotificationProperties properties, Environment env) {
		this.properties = properties;
		this.allowLocalTestLoopback = env == null || !env.acceptsProfiles(Profiles.of("prod"));
		SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory() {
			@Override
			protected void prepareConnection(HttpURLConnection connection, String httpMethod) throws IOException {
				super.prepareConnection(connection, httpMethod);
				connection.setInstanceFollowRedirects(false);
			}
		};
		requestFactory.setConnectTimeout(5000);
		requestFactory.setReadTimeout(10000);
		this.restClient = RestClient.builder().requestFactory(requestFactory).build();
	}

	@Override
	public void sendOtp(String normalizedPhone, String otpCode, long ttlSeconds) {
		if (properties.hasOtpWebhookConfigured()) {
			URI target = OutboundUrlValidator.validateExternalUrl(
					properties.getOtpWebhookUrl(), allowLocalTestLoopback, "app.notification.otp-webhook-url");
			var resp = restClient.post()
					.uri(target)
					.header("Authorization", "Bearer " + properties.getOtpWebhookToken())
					.contentType(MediaType.APPLICATION_JSON)
					.body(Map.of(
							"phone", normalizedPhone,
							"otp", otpCode,
							"ttlSeconds", ttlSeconds))
					.retrieve()
					.toBodilessEntity();
			if (!resp.getStatusCode().is2xxSuccessful()) {
				throw new IllegalStateException("OTP webhook rejected with status " + resp.getStatusCode());
			}
			log.info("OTP dispatched via SMS webhook to {} (ttl={}s)", maskPhone(normalizedPhone), ttlSeconds);
			return;
		}

		if (properties.hasWhatsappConfigured()) {
			URI target = OutboundUrlValidator.validateExternalUrl(
					properties.getWhatsappApiUrl(), allowLocalTestLoopback, "app.notification.whatsapp-api-url");
			Map<String, Object> body = new LinkedHashMap<>();
			body.put("messaging_product", "whatsapp");
			body.put("to", normalizedPhone);
			if (properties.getOtpTemplateName() != null && !properties.getOtpTemplateName().isBlank()) {
				body.put("type", "template");
				body.put("template", Map.of(
						"name", properties.getOtpTemplateName().trim(),
						"language", Map.of("code", "en_US"),
						"components", List.of(
								Map.of("type", "body", "parameters", List.of(Map.of("type", "text", "text", otpCode))),
								Map.of("type", "button", "sub_type", "url", "index", "0",
										"parameters", List.of(Map.of("type", "text", "text", otpCode))))));
			} else {
				body.put("type", "text");
				body.put("text", Map.of("body",
						"Your Haven & Hearth verification OTP is " + otpCode + ". Valid for "
								+ Math.max(1L, ttlSeconds / 60L) + " minutes."));
			}
			var resp = restClient.post()
					.uri(target)
					.header("Authorization", "Bearer " + properties.getWhatsappApiToken())
					.contentType(MediaType.APPLICATION_JSON)
					.body(body)
					.retrieve()
					.toBodilessEntity();
			if (!resp.getStatusCode().is2xxSuccessful()) {
				throw new IllegalStateException("WhatsApp OTP gateway rejected with status " + resp.getStatusCode());
			}
			log.info("OTP dispatched via WhatsApp Cloud API to {} (ttl={}s)", maskPhone(normalizedPhone), ttlSeconds);
			return;
		}

		log.info("OTP dispatched to {} (ttl={}s, no external messaging endpoint configured)",
				maskPhone(normalizedPhone), ttlSeconds);
	}

	private static String maskPhone(String normalizedPhone) {
		return normalizedPhone != null && normalizedPhone.length() > 4
				? "***" + normalizedPhone.substring(normalizedPhone.length() - 4)
				: "***";
	}
}
