package com.homestay.booking.controller;

import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.enums.InvoiceType;
import jakarta.validation.Valid;
import java.util.Locale;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.BookingHoldService;

@RestController
@RequestMapping("/api/v1/bookings")
public class BookingController {

	private final BookingHoldService holdService;
	private final BookingRepository bookingRepository;
	private final InvoiceRepository invoiceRepository;
	private final FinanceLedgerService financeLedgerService;

	public BookingController(
			BookingHoldService holdService,
			BookingRepository bookingRepository,
			InvoiceRepository invoiceRepository,
			FinanceLedgerService financeLedgerService) {
		this.holdService = holdService;
		this.bookingRepository = bookingRepository;
		this.invoiceRepository = invoiceRepository;
		this.financeLedgerService = financeLedgerService;
	}

	@PostMapping("/hold")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<BookingHoldResponse> createHold(
			@RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
			@Valid @RequestBody BookingHoldRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingHoldService.BookingHoldResult result = holdService.createDirectHold(
				request, idempotencyKey, actor.userId());
		HttpStatus status = result.idempotentReplay() ? HttpStatus.OK : HttpStatus.CREATED;
		return ResponseEntity.status(status).body(result.response());
	}

	@GetMapping("/{code}/status")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<BookingStatusResponse> getStatus(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorize(code, actor);
		String invoiceNumber = invoiceRepository
				.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(booking.getId(), InvoiceType.GUEST_ACCOMMODATION)
				.map(InvoiceEntity::getInvoiceNumber)
				.orElse(null);
		return ResponseEntity.ok(new BookingStatusResponse(
				booking.getBookingCode(),
				booking.getStatus(),
				booking.getSource(),
				booking.getPropertyId(),
				booking.getUnitId(),
				booking.getCheckIn(),
				booking.getCheckOut(),
				booking.getAdults(),
				booking.getChildren(),
				booking.getTotalPayable(),
				booking.getSecurityDeposit(),
				booking.getRazorpayOrderId(),
				booking.getExpiresAt(),
				invoiceNumber));
	}

	@GetMapping("/{code}/invoice")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<byte[]> downloadInvoice(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorize(code, actor);
		byte[] pdf = financeLedgerService.loadBookingInvoicePdf(booking);
		return ResponseEntity.ok()
				.contentType(MediaType.APPLICATION_PDF)
				.header(HttpHeaders.CONTENT_DISPOSITION,
						"attachment; filename=\"" + booking.getBookingCode() + "-invoice.pdf\"")
				.body(pdf);
	}

	private BookingEntity findAndAuthorize(String code, AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCode(code.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		if (actor.role() != UserRole.ADMIN && !booking.getGuestId().equals(actor.userId())) {
			throw new ForbiddenException("BOOKING_ACCESS_DENIED", "You cannot access another guest's booking");
		}
		return booking;
	}
}
