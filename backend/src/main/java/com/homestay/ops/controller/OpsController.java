package com.homestay.ops.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.ops.dto.GuestKycResponse;
import com.homestay.ops.dto.OpsBookingDetailResponse;
import com.homestay.ops.dto.OpsCheckoutRequest;
import com.homestay.ops.dto.OpsInspectionPhotoResponse;
import com.homestay.ops.dto.OpsSignedUrlResponse;
import com.homestay.ops.dto.OpsTodayResponse;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.service.OpsService;

@RestController
@RequestMapping("/api/v1/ops")
@PreAuthorize("hasAnyRole('CARETAKER', 'ADMIN')")
public class OpsController {

	private final OpsService opsService;

	public OpsController(OpsService opsService) {
		this.opsService = opsService;
	}

	@GetMapping("/today")
	public ResponseEntity<OpsTodayResponse> getTodayRoster(
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
			@RequestParam(required = false) UUID propertyId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.getTodayRoster(date, propertyId, actor));
	}

	@GetMapping("/bookings/{bookingCode}")
	public ResponseEntity<OpsBookingDetailResponse> getBookingDetail(
			@PathVariable String bookingCode,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.getBookingDetail(bookingCode, actor));
	}

	@PostMapping(value = "/bookings/{bookingCode}/kyc", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<GuestKycResponse> uploadMissingKyc(
			@PathVariable String bookingCode,
			@RequestParam String guestName,
			@RequestParam GuestIdType idType,
			@RequestParam(defaultValue = "false") boolean foreignNational,
			@RequestPart("file") MultipartFile file,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(opsService.uploadKycForBooking(bookingCode, guestName, idType, foreignNational, file, actor));
	}

	@GetMapping("/kyc/{kycId}/signed-url")
	public ResponseEntity<OpsSignedUrlResponse> getKycSignedUrl(
			@PathVariable UUID kycId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.getKycSignedUrl(kycId, actor));
	}

	@GetMapping("/inspection-photos/{photoId}/signed-url")
	public ResponseEntity<OpsSignedUrlResponse> getInspectionPhotoSignedUrl(
			@PathVariable UUID photoId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.getInspectionPhotoSignedUrl(photoId, actor));
	}

	@PostMapping("/kyc/{kycId}/verify")
	public ResponseEntity<GuestKycResponse> verifyKyc(
			@PathVariable UUID kycId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.verifyKyc(kycId, actor));
	}

	@PostMapping("/bookings/{bookingCode}/checkin")
	public ResponseEntity<OpsBookingDetailResponse> markCheckedIn(
			@PathVariable String bookingCode,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.markCheckedIn(bookingCode, actor));
	}

	@PostMapping("/bookings/{bookingCode}/checkout")
	public ResponseEntity<OpsBookingDetailResponse> markCheckedOut(
			@PathVariable String bookingCode,
			@Valid @RequestBody OpsCheckoutRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(opsService.markCheckedOut(bookingCode, request, actor));
	}

	@PostMapping(value = "/bookings/{bookingCode}/inspection-photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<OpsInspectionPhotoResponse> uploadInspectionPhoto(
			@PathVariable String bookingCode,
			@RequestPart("file") MultipartFile file,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(opsService.uploadInspectionPhoto(bookingCode, file, actor));
	}
}
