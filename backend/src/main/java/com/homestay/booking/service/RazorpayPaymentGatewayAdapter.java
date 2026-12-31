package com.homestay.booking.service;

import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.security.OutboundUrlValidator;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.homestay.booking.entity.BookingEntity;

@Component
public class RazorpayPaymentGatewayAdapter implements PaymentGatewayAdapter {

	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100");
	private final RazorpayProperties props;
	private final ObjectMapper objectMapper;
	private final HttpClient httpClient;

	public RazorpayPaymentGatewayAdapter(RazorpayProperties props, ObjectMapper objectMapper) {
		this.props = props;
		this.objectMapper = objectMapper;
		this.httpClient = HttpClient.newBuilder()
				.connectTimeout(Duration.ofSeconds(10))
				.followRedirects(HttpClient.Redirect.NEVER)
				.build();
	}

	@Override
	public String getPublicKeyId() {
		return props.isLiveConfigured() ? props.getKeyId() : "rzp_test_stub";
	}

	@Override
	public OrderCreationResult createOrder(BookingEntity booking) {
		long amountInPaise = booking.getTotalPayable()
				.multiply(ONE_HUNDRED)
				.setScale(0, RoundingMode.HALF_UP)
				.longValueExact();

		if (!props.isLiveConfigured()) {
			ensureStubAllowed();
			String stubOrderId = "order_stub_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
			return new OrderCreationResult(stubOrderId, amountInPaise, "rzp_test_stub");
		}

		String payload = objectMapper.writeValueAsString(Map.of(
				"amount", amountInPaise,
				"currency", "INR",
				"receipt", booking.getBookingCode(),
				"notes", Map.of("bookingCode", booking.getBookingCode())));

		JsonNode json = postRazorpay("/orders", payload, null);
		return new OrderCreationResult(json.path("id").stringValue(), amountInPaise, props.getKeyId());
	}

	@Override
	public String createPaymentLink(BookingEntity booking, int holdTtlMinutes) {
		return createPaymentLinkDetails(booking, holdTtlMinutes).shortUrl();
	}

	@Override
	public PaymentLinkResult createPaymentLinkDetails(BookingEntity booking, int holdTtlMinutes) {
		long amountInPaise = booking.getTotalPayable()
				.multiply(ONE_HUNDRED)
				.setScale(0, RoundingMode.HALF_UP)
				.longValueExact();

		if (!props.isLiveConfigured()) {
			ensureStubAllowed();
			String linkId = "plink_stub_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
			return new PaymentLinkResult(linkId, "https://rzp.io/stub/" + booking.getBookingCode(), null);
		}

		long expireBy = Instant.now().plus(Duration.ofMinutes(holdTtlMinutes)).getEpochSecond();
		String payload = objectMapper.writeValueAsString(Map.of(
				"amount", amountInPaise,
				"currency", "INR",
				"reference_id", booking.getBookingCode(),
				"description", "Villa Booking " + booking.getBookingCode(),
				"expire_by", expireBy));
		JsonNode json = postRazorpay("/payment_links", payload, null);
		String linkId = json.path("id").stringValue(null);
		String shortUrl = json.path("short_url").stringValue(null);
		String orderId = json.path("order_id").stringValue(null);
		return new PaymentLinkResult(linkId, shortUrl, orderId);
	}

	@Override
	public String refundPayment(String razorpayPaymentId, BigDecimal refundAmount) {
		return refundPayment(razorpayPaymentId, refundAmount, null);
	}

	@Override
	public String refundPayment(String razorpayPaymentId, BigDecimal refundAmount, String idempotencyKey) {
		long amountInPaise = refundAmount.multiply(ONE_HUNDRED).setScale(0, RoundingMode.HALF_UP).longValueExact();
		if (!props.isLiveConfigured()) {
			ensureStubAllowed();
			return "rfnd_stub_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
		}
		if (razorpayPaymentId == null || razorpayPaymentId.isBlank()) {
			throw new IllegalArgumentException("razorpayPaymentId is required for live refund");
		}
		String encodedId = URLEncoder.encode(razorpayPaymentId.trim(), StandardCharsets.UTF_8);
		String payload = objectMapper.writeValueAsString(Map.of("amount", amountInPaise));
		JsonNode json = postRazorpay("/payments/" + encodedId + "/refund", payload, idempotencyKey);
		return json.path("id").stringValue();
	}

	@Override
	public boolean verifyWebhookSignature(String rawBody, String signatureHeader) {
		String secret = props.getWebhookSecret();
		if (rawBody == null || secret == null || secret.isBlank()
				|| signatureHeader == null || signatureHeader.isBlank()) {
			return false;
		}
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			byte[] expectedHmac = mac.doFinal(rawBody.getBytes(StandardCharsets.UTF_8));
			String expectedHex = HexFormat.of().formatHex(expectedHmac);
			return MessageDigest.isEqual(
					expectedHex.getBytes(StandardCharsets.UTF_8),
					signatureHeader.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
		}
		catch (NoSuchAlgorithmException | InvalidKeyException ex) {
			throw new IllegalStateException("HMAC-SHA256 verification error", ex);
		}
	}

	private void ensureStubAllowed() {
		if (!props.isAllowStub()) {
			throw new IllegalStateException("Razorpay live credentials are not configured and stub mode is disabled");
		}
	}

	private JsonNode postRazorpay(String path, String jsonBody, String idempotencyKey) {
		String auth = Base64.getEncoder().encodeToString(
				(props.getKeyId() + ":" + props.getKeySecret()).getBytes(StandardCharsets.UTF_8));
		String normalizedBase = props.getBaseUrl().replaceAll("/+$", "");
		URI target = OutboundUrlValidator.validateExternalUrl(
				normalizedBase + path, true, "app.razorpay.base-url");
		HttpRequest.Builder builder = HttpRequest.newBuilder()
				.uri(target)
				.header("Authorization", "Basic " + auth)
				.header("Content-Type", "application/json")
				.timeout(Duration.ofSeconds(15))
				.POST(HttpRequest.BodyPublishers.ofString(jsonBody));
		if (idempotencyKey != null && !idempotencyKey.isBlank()) {
			builder.header("X-Razorpay-Idempotency", idempotencyKey);
		}
		HttpRequest request = builder.build();
		try {
			HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
			if (response.statusCode() < 200 || response.statusCode() >= 300) {
				throw new IllegalStateException("Razorpay API error status=" + response.statusCode());
			}
			return objectMapper.readTree(response.body());
		}
		catch (IOException | InterruptedException ex) {
			if (ex instanceof InterruptedException) {
				Thread.currentThread().interrupt();
			}
			throw new IllegalStateException("Razorpay communication failed", ex);
		}
	}
}
