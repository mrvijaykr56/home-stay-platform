package com.homestay.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.common.auth.UserRole;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.ops.dto.GuestKycResponse;
import com.homestay.ops.dto.OpsBookingDetailResponse;
import com.homestay.ops.dto.OpsCaretakerAssignmentRequest;
import com.homestay.ops.dto.OpsCaretakerAssignmentResponse;
import com.homestay.ops.dto.OpsCheckoutRequest;
import com.homestay.ops.dto.OpsSignedUrlResponse;
import com.homestay.ops.dto.OpsTodayResponse;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import com.homestay.ops.controller.AdminCaretakerController;
import com.homestay.ops.controller.GuestKycController;
import com.homestay.ops.controller.OpsController;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.service.GuestKycService;
import com.homestay.ops.service.OpsService;

class OpsControllersUnitTest {

	private static final UUID ACTOR = UUID.randomUUID();
	private static final AuthenticatedUser CARETAKER =
			new AuthenticatedUser(ACTOR, UserRole.CARETAKER, "+919711100201", null);
	private static final AuthenticatedUser ADMIN =
			new AuthenticatedUser(ACTOR, UserRole.ADMIN, "+919999999999", "admin@test.in");

	@Test
	void opsGuestKycAndAdminCaretakerControllersDelegateCleanly() {
		OpsService opsSvc = mock(OpsService.class);
		OpsController opsCtrl = new OpsController(opsSvc);

		UUID propId = UUID.randomUUID();
		UUID kycId = UUID.randomUUID();
		LocalDate today = LocalDate.of(2027, 4, 10);

		OpsTodayResponse roster = new OpsTodayResponse(
				today, new OpsTodayResponse.MealHeadcountDto(0, 0, 0, 0), List.of(), List.of());
		when(opsSvc.getTodayRoster(today, propId, CARETAKER)).thenReturn(roster);
		assertThat(opsCtrl.getTodayRoster(today, propId, CARETAKER).getBody().date()).isEqualTo(today);

		OpsBookingDetailResponse detail = new OpsBookingDetailResponse(
				"HS-1", UUID.randomUUID(), "Guest", propId, "Deodar Crest",
				"Entire Villa", "MAP", today, today.plusDays(2),
				2, 0, 0, "+919800000000", com.homestay.booking.enums.BookingStatus.CONFIRMED, List.of(), List.of());
		when(opsSvc.getBookingDetail("HS-1", CARETAKER)).thenReturn(detail);
		assertThat(opsCtrl.getBookingDetail("HS-1", CARETAKER).getBody().bookingCode()).isEqualTo("HS-1");

		MockMultipartFile file = new MockMultipartFile("file", "id.jpg", "image/jpeg", new byte[]{1, 2, 3});
		GuestKycResponse kyc = new GuestKycResponse(
				kycId, UUID.randomUUID(), "Guest", GuestIdType.AADHAAR, false, false, Instant.now());
		when(opsSvc.uploadKycForBooking("HS-1", "Guest", GuestIdType.AADHAAR, false, file, CARETAKER))
				.thenReturn(kyc);
		assertThat(opsCtrl.uploadMissingKyc("HS-1", "Guest", GuestIdType.AADHAAR, false, file, CARETAKER)
				.getStatusCode()).isEqualTo(HttpStatus.CREATED);

		OpsSignedUrlResponse signed = new OpsSignedUrlResponse(kycId, "Guest", "local://id.jpg", 300L, Instant.now());
		when(opsSvc.getKycSignedUrl(kycId, CARETAKER)).thenReturn(signed);
		assertThat(opsCtrl.getKycSignedUrl(kycId, CARETAKER).getBody().expiresInSeconds()).isEqualTo(300L);

		when(opsSvc.verifyKyc(kycId, CARETAKER)).thenReturn(kyc);
		assertThat(opsCtrl.verifyKyc(kycId, CARETAKER).getBody().id()).isEqualTo(kycId);

		when(opsSvc.markCheckedIn("HS-1", CARETAKER)).thenReturn(detail);
		assertThat(opsCtrl.markCheckedIn("HS-1", CARETAKER).getStatusCode()).isEqualTo(HttpStatus.OK);

		OpsCheckoutRequest coReq = new OpsCheckoutRequest(true, true, true, 0, false, "All good");
		when(opsSvc.markCheckedOut("HS-1", coReq, CARETAKER)).thenReturn(detail);
		assertThat(opsCtrl.markCheckedOut("HS-1", coReq, CARETAKER).getStatusCode()).isEqualTo(HttpStatus.OK);

		// GuestKycController
		GuestKycService kycSvc = mock(GuestKycService.class);
		GuestKycController kycCtrl = new GuestKycController(kycSvc);
		when(kycSvc.uploadKyc("HS-1", "Guest", GuestIdType.PASSPORT, true, file, ADMIN)).thenReturn(kyc);
		assertThat(kycCtrl.uploadKyc("HS-1", "Guest", GuestIdType.PASSPORT, true, file, ADMIN)
				.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		when(kycSvc.listKyc("HS-1", ADMIN)).thenReturn(List.of(kyc));
		assertThat(kycCtrl.listKyc("HS-1", ADMIN).getBody()).hasSize(1);

		// AdminCaretakerController
		AdminCaretakerController ctCtrl = new AdminCaretakerController(opsSvc);
		OpsCaretakerAssignmentRequest assignReq = new OpsCaretakerAssignmentRequest("+919711100201", "Bhim");
		OpsCaretakerAssignmentResponse assignRes = new OpsCaretakerAssignmentResponse(
				propId, ACTOR, "Bhim", "+919711100201", Instant.now());
		when(opsSvc.listCaretakers(propId)).thenReturn(List.of(assignRes));
		assertThat(ctCtrl.list(propId).getBody()).hasSize(1);
		when(opsSvc.assignCaretaker(propId, assignReq, ADMIN.userId())).thenReturn(assignRes);
		assertThat(ctCtrl.assign(propId, assignReq, ADMIN).getStatusCode()).isEqualTo(HttpStatus.CREATED);
	}
}
