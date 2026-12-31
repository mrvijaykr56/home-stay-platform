package com.homestay.booking.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.booking.service.BookingConfirmationService;

@RestController
@RequestMapping("/api/v1/webhooks")
public class RazorpayWebhookController {

	private final BookingConfirmationService confirmationService;

	public RazorpayWebhookController(BookingConfirmationService confirmationService) {
		this.confirmationService = confirmationService;
	}

	@PostMapping("/razorpay")
	public ResponseEntity<Void> handleWebhook(
			@RequestHeader(value = "X-Razorpay-Signature", required = false) String signature,
			@RequestBody String rawBody) {
		confirmationService.processRazorpayWebhook(rawBody, signature);
		return ResponseEntity.ok().build();
	}
}
