package com.homestay.booking.controller;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

/**
 * Dev-only controller that emits a genuine HMAC-SHA256 signed Razorpay webhook for local checkout testing.
 */
@RestController
@Profile("dev")
@RequestMapping("/api/v1/dev/payments")
public class DevPaymentSimulationController {

	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100");

	private final BookingRepository bookingRepository;
	private final BookingConfirmationService confirmationService;
	private final RazorpayProperties razorpayProperties;
	private final ObjectMapper objectMapper;

	public DevPaymentSimulationController(
			BookingRepository bookingRepository,
			BookingConfirmationService confirmationService,
			RazorpayProperties razorpayProperties,
			ObjectMapper objectMapper) {
		this.bookingRepository = bookingRepository;
		this.confirmationService = confirmationService;
		this.razorpayProperties = razorpayProperties;
		this.objectMapper = objectMapper;
	}

	@PostMapping("/simulate-success")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<SimulatePaymentResponse> simulateSuccess(
			@Valid @RequestBody SimulatePaymentRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		if (!razorpayProperties.isAllowStub()) {
			throw new BadRequestException("DEV_PAYMENT_STUB_DISABLED", "Stub payment simulation is disabled");
		}
		String secret = razorpayProperties.getWebhookSecret();
		if (secret == null || secret.isBlank()) {
			throw new BadRequestException("WEBHOOK_SECRET_MISSING", "RAZORPAY_WEBHOOK_SECRET is required");
		}
		BookingEntity booking = bookingRepository
				.findByBookingCode(request.bookingCode().trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		if (actor.role() != UserRole.ADMIN && !booking.getGuestId().equals(actor.userId())) {
			throw new ForbiddenException("BOOKING_ACCESS_DENIED", "You cannot simulate payment for another guest's booking");
		}
		if (booking.getStatus() == BookingStatus.CONFIRMED) {
			return ResponseEntity.ok(new SimulatePaymentResponse(
					booking.getBookingCode(),
					booking.getStatus(),
					booking.getRazorpayPaymentId()));
		}
		String paymentId = "pay_dev_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
		long amountPaise = booking.getTotalPayable()
				.multiply(ONE_HUNDRED)
				.setScale(0, RoundingMode.HALF_UP)
				.longValueExact();
		String payload = objectMapper.writeValueAsString(Map.of(
				"event", "payment.captured",
				"payload", Map.of(
						"payment", Map.of(
								"entity", Map.of(
										"id", paymentId,
										"order_id", booking.getRazorpayOrderId(),
										"amount", amountPaise,
										"currency", "INR")))));
		String signature = hmacSha256Hex(payload, secret);
		confirmationService.processRazorpayWebhook(payload, signature);
		return ResponseEntity.ok(new SimulatePaymentResponse(
				booking.getBookingCode(),
				BookingStatus.CONFIRMED,
				paymentId));
	}

	private static String hmacSha256Hex(String body, String secret) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
		}
		catch (NoSuchAlgorithmException | InvalidKeyException ex) {
			throw new IllegalStateException("HMAC calculation failed", ex);
		}
	}

	public record SimulatePaymentRequest(@NotBlank(message = "bookingCode is required") String bookingCode) {
	}

	public record SimulatePaymentResponse(String bookingCode, BookingStatus status, String paymentId) {
	}
}
