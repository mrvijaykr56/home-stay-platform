package com.homestay.booking.controller;

import com.homestay.booking.dto.BookingCancellationResponse;
import com.homestay.common.security.AuthenticatedUser;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.booking.service.BookingCancellationService;

@RestController
@RequestMapping("/api/v1/admin/bookings")
@PreAuthorize("hasRole('ADMIN')")
public class AdminBookingCancellationController {

	private final BookingCancellationService cancellationService;

	public AdminBookingCancellationController(BookingCancellationService cancellationService) {
		this.cancellationService = cancellationService;
	}

	@PostMapping("/{code}/cancel")
	public ResponseEntity<BookingCancellationResponse> cancel(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(cancellationService.cancelBooking(code, actor.userId()));
	}
}
