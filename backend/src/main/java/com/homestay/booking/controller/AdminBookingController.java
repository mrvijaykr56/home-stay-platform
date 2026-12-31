package com.homestay.booking.controller;

import com.homestay.booking.dto.AdminBookingSummaryResponse;
import com.homestay.booking.dto.AdminManualBookingRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.service.AdminManualBookingService;

@RestController
@RequestMapping("/api/v1/admin/bookings")
@PreAuthorize("hasRole('ADMIN')")
public class AdminBookingController {

	private final AdminManualBookingService manualBookingService;

	public AdminBookingController(AdminManualBookingService manualBookingService) {
		this.manualBookingService = manualBookingService;
	}

	@GetMapping
	public ResponseEntity<List<AdminBookingSummaryResponse>> listBookings(
			@RequestParam(required = false) UUID propertyId,
			@RequestParam(required = false) BookingStatus status) {
		return ResponseEntity.ok(manualBookingService.listBookings(propertyId, status));
	}

	@PostMapping("/manual")
	public ResponseEntity<BookingHoldResponse> createManualBooking(
			@Valid @RequestBody AdminManualBookingRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(manualBookingService.createManualWhatsappBooking(request, actor.userId()));
	}
}
