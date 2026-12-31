package com.homestay.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.auth.ExternalOtpDeliveryAdapter;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BootstrapAdminProperties;
import com.homestay.common.config.CorsProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.notification.entity.ProcessedOutboxEventEntity;
import com.homestay.notification.repository.ProcessedOutboxEventRepository;
import com.homestay.notification.service.NotificationConsumer;
import com.homestay.notification.service.NotificationDeliveryService;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class ProdProfileCutoverTest {

	@Test
	void strictProdValidatorRejectsMissingIntegrationsAndPlaceholdersAndAcceptsCompleteProdConfig() {
		AuthProperties auth = validAuth();
		RazorpayProperties rp = validRazorpay();
		NotificationProperties np = validNotifications();
		StorageProperties sp = validStorage();
		CorsProperties cors = new CorsProperties();
		cors.setAllowedOrigins(List.of("https://havenandhearth.in"));
		BootstrapAdminProperties admin = new BootstrapAdminProperties();

		new ProdSecurityValidator(auth, rp, np, sp, cors, admin, true).validateProdPosture();

		// Wildcard CORS rejected
		CorsProperties badCors = new CorsProperties();
		badCors.setAllowedOrigins(List.of("*"));
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, rp, np, sp, badCors, admin, true).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Missing R2 rejected
		StorageProperties noR2 = new StorageProperties();
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, rp, np, noR2, cors, admin, true).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Localhost media CDN URL rejected
		StorageProperties badCdn = validStorage();
		badCdn.setPublicMediaCdnBaseUrl("http://localhost:8080/media");
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, rp, np, badCdn, cors, admin, true).validateProdPosture())
				.isInstanceOf(IllegalArgumentException.class);

		// Placeholder Razorpay webhook secret rejected
		RazorpayProperties placeholderWebhook = validRazorpay();
		placeholderWebhook.setWebhookSecret("replace-with-razorpay-webhook-secret");
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, placeholderWebhook, np, sp, cors, admin, true)
				.validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Missing OTP delivery channel rejected
		NotificationProperties noOtp = new NotificationProperties();
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, rp, noOtp, sp, cors, admin, true).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Short bootstrap admin password rejected
		BootstrapAdminProperties weakAdmin = new BootstrapAdminProperties();
		weakAdmin.setPhone("+919800000099");
		weakAdmin.setEmail("ops-admin@havenandhearth.in");
		weakAdmin.setPassword("short");
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, rp, np, sp, cors, weakAdmin, true).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Short JWT secret rejected
		AuthProperties shortJwt = new AuthProperties();
		shortJwt.setJwtSecret("too-short-secret");
		shortJwt.setCookieSecure(true);
		assertThatThrownBy(() -> new ProdSecurityValidator(shortJwt, rp, np, sp, cors, admin, true).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void externalOtpAndEmailDeliveryDispatchAuthenticatedPayloadsAndBlockRedirects() throws Exception {
		AtomicReference<String> authHeader = new AtomicReference<>();
		AtomicReference<String> bodyCapture = new AtomicReference<>();

		HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/otp", exchange -> {
			authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
			try (InputStream is = exchange.getRequestBody()) {
				bodyCapture.set(new String(is.readAllBytes(), StandardCharsets.UTF_8));
			}
			exchange.sendResponseHeaders(200, 0);
			exchange.close();
		});
		server.createContext("/email", exchange -> {
			authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
			try (InputStream is = exchange.getRequestBody()) {
				bodyCapture.set(new String(is.readAllBytes(), StandardCharsets.UTF_8));
			}
			exchange.sendResponseHeaders(202, 0);
			exchange.close();
		});
		server.createContext("/redirect", exchange -> {
			exchange.getResponseHeaders().add("Location", "http://169.254.169.254/latest/meta-data/");
			exchange.sendResponseHeaders(302, -1);
			exchange.close();
		});
		server.start();
		try {
			int port = server.getAddress().getPort();
			NotificationProperties props = new NotificationProperties();
			props.setOtpWebhookUrl("http://127.0.0.1:" + port + "/otp");
			props.setOtpWebhookToken("otp-bearer-token");
			props.setEmailFrom("concierge@havenandhearth.in");
			props.setEmailApiUrl("http://127.0.0.1:" + port + "/email");
			props.setEmailApiKey("email-api-secret");

			ExternalOtpDeliveryAdapter otpAdapter = new ExternalOtpDeliveryAdapter(props);
			otpAdapter.sendOtp("+919876543210", "654321", 300);
			assertThat(authHeader.get()).isEqualTo("Bearer otp-bearer-token");
			assertThat(bodyCapture.get()).contains("+919876543210").contains("654321");

			NotificationProperties waTemplateProps = new NotificationProperties();
			waTemplateProps.setWhatsappApiUrl("http://127.0.0.1:" + port + "/otp");
			waTemplateProps.setWhatsappApiToken("wa-token-xyz");
			waTemplateProps.setOtpTemplateName("auth_otp_v1");
			new ExternalOtpDeliveryAdapter(waTemplateProps).sendOtp("+919876543210", "112233", 300);
			assertThat(authHeader.get()).isEqualTo("Bearer wa-token-xyz");
			assertThat(bodyCapture.get()).contains("\"type\":\"template\"").contains("auth_otp_v1");

			NotificationDeliveryService deliveryService = new NotificationDeliveryService(props);
			deliveryService.sendEmail("BOOKING_CONFIRMED", Map.of(
					"bookingCode", "HS-PROD01",
					"propertyName", "Nanda Skyglass",
					"guestEmail", "guest@example.com",
					"totalPayable", "42500.00"));
			assertThat(authHeader.get()).isEqualTo("Bearer email-api-secret");
			assertThat(bodyCapture.get())
					.contains("guest@example.com")
					.contains("Reservation Confirmed (HS-PROD01)")
					.contains("concierge@havenandhearth.in");

			// 3xx redirect must NOT be followed
			props.setEmailApiUrl("http://127.0.0.1:" + port + "/redirect");
			assertThatThrownBy(() -> deliveryService.sendEmail("BOOKING_CONFIRMED", Map.of(
					"bookingCode", "HS-RDR",
					"guestEmail", "guest@example.com")))
					.isInstanceOf(RuntimeException.class);
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void notificationConsumerDeduplicatesBothWhatsAppAndEmailChannelsIndependently() {
		NotificationProperties props = new NotificationProperties();
		NotificationDeliveryService delivery = new NotificationDeliveryService(props);
		ProcessedOutboxEventRepository repo = mock(ProcessedOutboxEventRepository.class);
		NotificationConsumer consumer = new NotificationConsumer(new ObjectMapper(), delivery, repo);

		UUID outboxId = UUID.randomUUID();
		UUID expectedEmailDedup = UUID.nameUUIDFromBytes(("EMAIL:" + outboxId).getBytes(StandardCharsets.UTF_8));
		when(repo.existsById(outboxId)).thenReturn(false).thenReturn(true);
		when(repo.existsById(expectedEmailDedup)).thenReturn(false).thenReturn(true);
		when(repo.saveAndFlush(any(ProcessedOutboxEventEntity.class)))
				.thenAnswer(inv -> inv.getArgument(0));

		String payload = """
				{"outboxId":"%s","eventType":"BOOKING_CONFIRMED","payload":{"bookingCode":"HS-DEDUP1"}}
				""".formatted(outboxId);

		consumer.onWhatsAppEvent(payload);
		consumer.onWhatsAppEvent(payload); // duplicate skipped
		consumer.onEmailEvent(payload);    // independent channel key delivers once
		consumer.onEmailEvent(payload);    // duplicate skipped

		assertThat(delivery.getRecentDeliveries()).hasSize(2);
		assertThat(delivery.getRecentDeliveries().get(0).channel()).isEqualTo("WHATSAPP");
		assertThat(delivery.getRecentDeliveries().get(1).channel()).isEqualTo("EMAIL");
		verify(repo, times(2)).saveAndFlush(any(ProcessedOutboxEventEntity.class));
	}

	private static AuthProperties validAuth() {
		AuthProperties auth = new AuthProperties();
		auth.setJwtSecret("prod-strong-jwt-signing-secret-with-64-chars-entropy-99887766");
		auth.setCookieSecure(true);
		return auth;
	}

	private static RazorpayProperties validRazorpay() {
		RazorpayProperties rp = new RazorpayProperties();
		rp.setAllowStub(false);
		rp.setKeyId("rzp_live_123456");
		rp.setKeySecret("rzp_live_secret_654321");
		rp.setWebhookSecret("whsec_live_valid_production_98765");
		rp.setBaseUrl("https://api.razorpay.com/v1");
		return rp;
	}

	private static NotificationProperties validNotifications() {
		NotificationProperties np = new NotificationProperties();
		np.setWhatsappApiUrl("https://graph.facebook.com/v20.0/12345/messages");
		np.setWhatsappApiToken("eaab_live_whatsapp_token");
		return np;
	}

	private static StorageProperties validStorage() {
		StorageProperties sp = new StorageProperties();
		sp.setR2Endpoint("https://acct123.r2.cloudflarestorage.com");
		sp.setR2AccessKeyId("r2-access-key");
		sp.setR2SecretAccessKey("r2-secret-key");
		sp.setPublicMediaCdnBaseUrl("https://cdn.havenandhearth.in");
		return sp;
	}
}
