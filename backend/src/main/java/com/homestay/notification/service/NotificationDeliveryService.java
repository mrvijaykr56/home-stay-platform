package com.homestay.notification.service;

import com.homestay.common.config.NotificationProperties;
import com.homestay.common.security.OutboundUrlValidator;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

/**
 * Dispatches rendered WhatsApp Cloud API and Email templates triggered by RabbitMQ outbox events.
 */
@Service
public class NotificationDeliveryService {

	private static final Logger log = LoggerFactory.getLogger(NotificationDeliveryService.class);

	private final NotificationProperties properties;
	private final RestClient restClient;
	private final boolean allowLocalTestLoopback;
	private final CopyOnWriteArrayList<DispatchedNotification> recentDeliveries = new CopyOnWriteArrayList<>();

	public NotificationDeliveryService(NotificationProperties properties) {
		this(properties, null);
	}

	@Autowired
	public NotificationDeliveryService(NotificationProperties properties, Environment env) {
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

	public void sendWhatsApp(String eventType, Map<String, Object> payload) {
		String body = renderTemplate("WHATSAPP", eventType, payload);
		if (properties.getWhatsappApiUrl() != null
				&& !properties.getWhatsappApiUrl().isBlank()
				&& properties.getWhatsappApiToken() != null
				&& !properties.getWhatsappApiToken().isBlank()) {
			URI safeTarget = OutboundUrlValidator.validateExternalUrl(
					properties.getWhatsappApiUrl(), allowLocalTestLoopback, "app.notification.whatsapp-api-url");
			Map<String, Object> apiBody = new LinkedHashMap<>();
			apiBody.put("messaging_product", "whatsapp");
			Object guestPhone = payload.get("guestPhone");
			if (guestPhone != null && !String.valueOf(guestPhone).isBlank()) {
				apiBody.put("to", String.valueOf(guestPhone));
			}
			apiBody.put("type", "text");
			apiBody.put("text", Map.of("body", body));
			var waResp = restClient.post()
					.uri(safeTarget)
					.header("Authorization", "Bearer " + properties.getWhatsappApiToken())
					.contentType(MediaType.APPLICATION_JSON)
					.body(apiBody)
					.retrieve()
					.toBodilessEntity();
			if (!waResp.getStatusCode().is2xxSuccessful()) {
				throw new IllegalStateException("WhatsApp API rejected with status " + waResp.getStatusCode());
			}
		}
		record("WHATSAPP", eventType, body, payload);
		log.info("[WHATSAPP DISPATCH] event={} bookingCode={}", eventType, safeStr(payload.get("bookingCode"), ""));
	}

	public void sendEmail(String eventType, Map<String, Object> payload) {
		String body = renderTemplate("EMAIL", eventType, payload);
		Object guestEmailObj = payload.get("guestEmail");
		String recipient = guestEmailObj != null ? String.valueOf(guestEmailObj).trim() : "";
		if (properties.hasEmailApiConfigured() && !recipient.isBlank()) {
			URI safeTarget = OutboundUrlValidator.validateExternalUrl(
					properties.getEmailApiUrl(), allowLocalTestLoopback, "app.notification.email-api-url");
			Map<String, Object> apiBody = new LinkedHashMap<>();
			apiBody.put("from", properties.getEmailFrom());
			apiBody.put("to", recipient);
			apiBody.put("subject", renderEmailSubject(eventType, payload));
			apiBody.put("text", body);
			var emailResp = restClient.post()
					.uri(safeTarget)
					.header("Authorization", "Bearer " + properties.getEmailApiKey())
					.contentType(MediaType.APPLICATION_JSON)
					.body(apiBody)
					.retrieve()
					.toBodilessEntity();
			if (!emailResp.getStatusCode().is2xxSuccessful()) {
				throw new IllegalStateException("Email API rejected with status " + emailResp.getStatusCode());
			}
		}
		record("EMAIL", eventType, body, payload);
		log.info("[EMAIL DISPATCH] from={} event={} bookingCode={}",
				properties.getEmailFrom(), eventType, safeStr(payload.get("bookingCode"), ""));
	}

	private static String renderEmailSubject(String eventType, Map<String, Object> payload) {
		String bookingCode = safeStr(payload.get("bookingCode"), "");
		String suffix = bookingCode.isBlank() ? "" : " (" + bookingCode + ")";
		return switch (eventType) {
			case "BOOKING_CONFIRMED" -> "Haven & Hearth — Reservation Confirmed" + suffix;
			case "WHATSAPP_PAYMENT_LINK_CREATED" -> "Haven & Hearth — Reservation Payment Link" + suffix;
			case "BOOKING_CANCELLED" -> "Haven & Hearth — Cancellation & Refund Update" + suffix;
			case "CHECKIN_COMPLETED" -> "Haven & Hearth — Welcome & Check-In Recorded" + suffix;
			case "CHECKOUT_COMPLETED" -> "Haven & Hearth — Checkout Completed" + suffix;
			default -> "Haven & Hearth — Notification" + suffix;
		};
	}

	public List<DispatchedNotification> getRecentDeliveries() {
		return Collections.unmodifiableList(recentDeliveries);
	}

	public void clearRecentDeliveries() {
		recentDeliveries.clear();
	}

	public static String renderTemplate(String channel, String eventType, Map<String, Object> payload) {
		String bookingCode = safeStr(payload.get("bookingCode"), "");
		String propertyName = safeStr(payload.get("propertyName"), "Haven & Hearth Villa");
		return switch (eventType) {
			case "BOOKING_CONFIRMED" -> String.format(
					"[%s] Booking %s confirmed at %s (%s to %s). Invoice %s | Total INR %s",
					channel,
					bookingCode,
					propertyName,
					safeStr(payload.get("checkIn"), ""),
					safeStr(payload.get("checkOut"), ""),
					safeStr(payload.get("invoiceNumber"), "Direct Property Invoice"),
					safeStr(payload.get("totalPayable"), ""));
			case "WHATSAPP_PAYMENT_LINK_CREATED" -> {
				String paymentLink = safeStr(payload.get("paymentLinkUrl"), "");
				String paymentNote = paymentLink.isBlank()
						? "Pay directly via UPI / bank transfer as shared by Concierge"
						: paymentLink;
				yield String.format(
						"[%s] Reservation hold %s at %s is ready. Pay before expiry (%s min): %s",
						channel,
						bookingCode,
						propertyName,
						safeStr(payload.get("holdTtlMinutes"), ""),
						paymentNote);
			}
			case "BOOKING_CANCELLED" -> String.format(
					"[%s] Booking %s cancelled at %s under %s tier. Refund INR %s initiated.",
					channel,
					bookingCode,
					propertyName,
					safeStr(payload.get("cancellationTier"), ""),
					safeStr(payload.get("refundAmount"), "0.00"));
			case "CHECKIN_COMPLETED" -> String.format(
					"[%s] Guest checked in for %s at %s.", channel, bookingCode, propertyName);
			case "CHECKOUT_COMPLETED" -> String.format(
					"[%s] Checkout inspection completed for %s (linen=%s, damageReported=%s, notes=%s).",
					channel,
					bookingCode,
					safeStr(payload.get("linenCount"), "0"),
					safeStr(payload.get("damageReported"), "false"),
					safeStr(payload.get("damageNotes"), ""));
			default -> String.format("[%s] Event %s for booking %s", channel, eventType, bookingCode);
		};
	}

	private static String safeStr(Object value, String fallback) {
		return value != null ? String.valueOf(value) : fallback;
	}

	private void record(String channel, String eventType, String body, Map<String, Object> payload) {
		if (recentDeliveries.size() > 200) {
			recentDeliveries.clear();
		}
		recentDeliveries.add(new DispatchedNotification(channel, eventType, body, payload, Instant.now()));
	}

	public record DispatchedNotification(
			String channel,
			String eventType,
			String renderedBody,
			Map<String, Object> payload,
			Instant dispatchedAt) {
	}
}
