package com.homestay.ops.controller;

import com.homestay.common.security.AuthenticatedUser;
import com.homestay.ops.dto.GuestKycResponse;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.service.GuestKycService;

@RestController
@RequestMapping("/api/v1/bookings")
public class GuestKycController {

	private final GuestKycService guestKycService;

	public GuestKycController(GuestKycService guestKycService) {
		this.guestKycService = guestKycService;
	}

	@GetMapping("/{code}/kyc")
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<List<GuestKycResponse>> listKyc(
			@PathVariable String code,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(guestKycService.listKyc(code, actor));
	}

	@PostMapping(value = "/{code}/kyc", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
	public ResponseEntity<GuestKycResponse> uploadKyc(
			@PathVariable String code,
			@RequestParam("guestName") String guestName,
			@RequestParam("idType") GuestIdType idType,
			@RequestParam(value = "foreignNational", defaultValue = "false") boolean foreignNational,
			@RequestPart("file") MultipartFile file,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(guestKycService.uploadKyc(code, guestName, idType, foreignNational, file, actor));
	}
}
