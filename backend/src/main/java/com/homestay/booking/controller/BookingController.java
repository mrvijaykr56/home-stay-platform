package com.homestay.booking.controller;

import com.homestay.booking.dto.BookingDetailResponse;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.service.BookingStatusEventBus;
import com.homestay.catalog.dto.CreateReviewRequest;
import com.homestay.catalog.dto.PropertyReviewResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.service.PropertyReviewService;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.service.FinanceLedgerService;
import jakarta.validation.Valid;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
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
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1/bookings")
public class BookingController {

	private final BookingHoldService holdService;
	private final BookingRepository bookingRepository;
	private final InvoiceRepository invoiceRepository;
	private final FinanceLedgerService financeLedgerService;
	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final BookingStatusEventBus eventBus;
	private final PropertyReviewService reviewService;

	public BookingController(
			BookingHoldService holdService,
			BookingRepository bookingRepository,
			InvoiceRepository invoiceRepository,
			FinanceLedgerService financeLedgerService) {
		this(holdService, bookingRepository, invoiceRepository, financeLedgerService, null, null, null, null);
	}

	public BookingController(
			BookingHoldService holdService,
			BookingRepository bookingRepository,
			InvoiceRepository invoiceRepository,
			FinanceLedgerService financeLedgerService,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository) {
		this(holdService, bookingRepository, invoiceRepository, financeLedgerService,
				propertyRepository, unitRepository, null, null);
	}

	@Autowired
	public BookingController(
			BookingHoldService holdService,
			BookingRepository bookingRepository,
			InvoiceRepository invoiceRepository,
			FinanceLedgerService financeLedgerService,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			BookingStatusEventBus eventBus,
			PropertyReviewService reviewService) {
		this.holdService = holdService;
		this.bookingRepository = bookingRepository;
		this.invoiceRepository = invoiceRepository;
		this.financeLedgerService = financeLedgerService;
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.eventBus = eventBus;
		this.reviewService = reviewService;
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

	@GetMapping("/{code}")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<BookingDetailResponse> getDetail(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorize(code, actor);
		String invoiceNumber = findGuestInvoiceNumber(booking);
		PropertyEntity property = propertyRepository != null
				? propertyRepository.findById(booking.getPropertyId()).orElse(null)
				: null;
		UnitEntity unit = unitRepository != null
				? unitRepository.findById(booking.getUnitId()).orElse(null)
				: null;
		return ResponseEntity.ok(new BookingDetailResponse(
				booking.getBookingCode(),
				booking.getStatus(),
				booking.getSource(),
				booking.getPropertyId(),
				property != null ? property.getName() : null,
				property != null ? property.getSlug() : null,
				property != null ? property.getCity() : null,
				property != null ? property.getAddress() : null,
				property != null ? property.getLatitude() : null,
				property != null ? property.getLongitude() : null,
				booking.getUnitId(),
				unit != null ? unit.getName() : null,
				booking.getCheckIn(),
				booking.getCheckOut(),
				booking.getAdults(),
				booking.getChildren(),
				booking.getPets(),
				booking.getBaseTariff(),
				booking.getExtraGuestTotal(),
				booking.getMealTotal(),
				booking.getDiscountAmount(),
				booking.getCgstAmount(),
				booking.getSgstAmount(),
				booking.getIgstAmount(),
				booking.getGstAmount(),
				booking.getSecurityDeposit(),
				booking.getTotalPayable(),
				booking.getRazorpayOrderId(),
				booking.getExpiresAt(),
				invoiceNumber));
	}

	@GetMapping("/{code}/status")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<BookingStatusResponse> getStatus(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorize(code, actor);
		String invoiceNumber = findGuestInvoiceNumber(booking);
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

	@GetMapping(value = "/{code}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public SseEmitter streamEvents(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorize(code, actor);
		BookingStatusResponse snapshot = new BookingStatusResponse(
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
				findGuestInvoiceNumber(booking));
		return eventBus.subscribe(booking.getBookingCode(), snapshot);
	}

	@PostMapping("/{code}/review")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<PropertyReviewResponse> submitReview(
			@PathVariable String code,
			@Valid @RequestBody CreateReviewRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(reviewService.submitReview(code, request, actor));
	}

	@GetMapping({"/{code}/invoice", "/{code}/invoice/pdf"})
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

	private String findGuestInvoiceNumber(BookingEntity booking) {
		return invoiceRepository
				.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(booking.getId(), InvoiceType.GUEST_ACCOMMODATION)
				.map(InvoiceEntity::getInvoiceNumber)
				.orElse(null);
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
