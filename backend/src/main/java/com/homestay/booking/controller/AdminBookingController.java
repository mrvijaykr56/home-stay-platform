package com.homestay.booking.controller;

import com.homestay.booking.dto.AdminBookingSummaryResponse;
import com.homestay.booking.dto.AdminManualBookingRequest;
import com.homestay.booking.dto.AdminOfflineConfirmRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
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
	private final BookingConfirmationService confirmationService;

	public AdminBookingController(AdminManualBookingService manualBookingService) {
		this(manualBookingService, null);
	}

	@Autowired
	public AdminBookingController(
			AdminManualBookingService manualBookingService,
			BookingConfirmationService confirmationService) {
		this.manualBookingService = manualBookingService;
		this.confirmationService = confirmationService;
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

	@PostMapping("/{code}/confirm-offline")
	public ResponseEntity<BookingStatusResponse> confirmOfflinePayment(
			@PathVariable String code,
			@Valid @RequestBody AdminOfflineConfirmRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(confirmationService.confirmOfflinePayment(
				code, request.paymentReference(), actor.userId()));
	}
}
