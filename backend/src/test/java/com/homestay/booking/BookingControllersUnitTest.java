package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.booking.dto.AdminManualBookingRequest;
import com.homestay.booking.dto.BookingCancellationResponse;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.booking.dto.OwnerCalendarResponse;
import com.homestay.booking.dto.OwnerDashboardResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.service.FinanceLedgerService;
import com.homestay.finance.repository.InvoiceRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import com.homestay.booking.controller.AdminBookingCancellationController;
import com.homestay.booking.controller.AdminBookingController;
import com.homestay.booking.controller.BookingController;
import com.homestay.booking.controller.OwnerPortalController;
import com.homestay.booking.controller.RazorpayWebhookController;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.AdminManualBookingService;
import com.homestay.booking.service.BookingCancellationService;
import com.homestay.booking.service.BookingConfirmationService;
import com.homestay.booking.service.BookingHoldService;
import com.homestay.booking.service.OwnerPortalService;

class BookingControllersUnitTest {

	private static final UUID ACTOR = UUID.randomUUID();
	private static final AuthenticatedUser GUEST =
			new AuthenticatedUser(ACTOR, UserRole.GUEST, "+919876543210", null);
	private static final AuthenticatedUser OWNER =
			new AuthenticatedUser(ACTOR, UserRole.OWNER, "+919811100101", "owner@test.in");
	private static final AuthenticatedUser ADMIN =
			new AuthenticatedUser(ACTOR, UserRole.ADMIN, "+919999999999", "admin@test.in");

	@Test
	void bookingControllerCoversHoldStatusInvoiceAndIdor() {
		BookingHoldService holdSvc = mock(BookingHoldService.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		InvoiceRepository invoiceRepo = mock(InvoiceRepository.class);
		FinanceLedgerService financeSvc = mock(FinanceLedgerService.class);
		BookingController ctrl = new BookingController(holdSvc, bookingRepo, invoiceRepo, financeSvc);

		UUID unitId = UUID.randomUUID();
		BookingHoldRequest req = new BookingHoldRequest(
				unitId, LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12),
				2, 0, 0, null, null, 2, 0, "Uttarakhand");
		BookingHoldResponse holdRes = new BookingHoldResponse(
				UUID.randomUUID(), "HS-1", BookingStatus.PENDING, BookingSource.DIRECT,
				10, "order_1", "rzp_test", 1000000L, new BigDecimal("10000"), Instant.now(), null);
		when(holdSvc.createDirectHold(req, "idem-1", ACTOR))
				.thenReturn(new BookingHoldService.BookingHoldResult(holdRes, false));
		assertThat(ctrl.createHold("idem-1", req, GUEST).getStatusCode()).isEqualTo(HttpStatus.CREATED);

		BookingEntity booking = new BookingEntity();
		booking.setBookingCode("HS-1");
		booking.setGuestId(ACTOR);
		booking.setStatus(BookingStatus.CONFIRMED);
		booking.setSource(BookingSource.DIRECT);
		booking.setPropertyId(UUID.randomUUID());
		booking.setUnitId(unitId);
		booking.setCheckIn(LocalDate.of(2027, 4, 10));
		booking.setCheckOut(LocalDate.of(2027, 4, 12));
		booking.setAdults(2);
		booking.setChildren(0);
		booking.setTotalPayable(new BigDecimal("10000"));
		booking.setSecurityDeposit(new BigDecimal("5000"));
		when(bookingRepo.findByBookingCode("HS-1")).thenReturn(Optional.of(booking));
		when(invoiceRepo.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(booking.getId(), com.homestay.finance.enums.InvoiceType.GUEST_ACCOMMODATION)).thenReturn(Optional.empty());
		assertThat(ctrl.getStatus("HS-1", GUEST).getBody().bookingCode()).isEqualTo("HS-1");
		assertThat(ctrl.getDetail("HS-1", GUEST).getBody().bookingCode()).isEqualTo("HS-1");

		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyEntity propEntity = new PropertyEntity();
		propEntity.setName("Villa Sol");
		propEntity.setSlug("villa-sol");
		propEntity.setCity("Nainital");
		propEntity.setAddress("Ridge");
		UnitEntity unitEntity = new UnitEntity();
		unitEntity.setName("Pine Suite");
		when(propRepo.findById(booking.getPropertyId())).thenReturn(Optional.of(propEntity));
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(unitEntity));
		BookingController fullCtrl = new BookingController(holdSvc, bookingRepo, invoiceRepo, financeSvc, propRepo, unitRepo);
		var detailBody = fullCtrl.getDetail("HS-1", GUEST).getBody();
		assertThat(detailBody.propertyName()).isEqualTo("Villa Sol");
		assertThat(detailBody.unitName()).isEqualTo("Pine Suite");

		// Cross-guest IDOR rejected
		AuthenticatedUser otherGuest = new AuthenticatedUser(UUID.randomUUID(), UserRole.GUEST, "+919000000000", null);
		assertThatThrownBy(() -> ctrl.getStatus("HS-1", otherGuest)).isInstanceOf(ForbiddenException.class);
	}

	@Test
	void ownerAdminCancellationAndWebhookControllersDelegateCleanly() {
		// OwnerPortalController
		OwnerPortalService ownerSvc = mock(OwnerPortalService.class);
		OwnerPortalController ownerCtrl = new OwnerPortalController(ownerSvc);
		UUID propId = UUID.randomUUID();
		when(ownerSvc.getDashboard(OWNER)).thenReturn(new OwnerDashboardResponse(
				"Owner", 1, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, List.of(), List.of()));
		assertThat(ownerCtrl.dashboard(OWNER).getBody().propertyCount()).isEqualTo(1);
		when(ownerSvc.getCalendar(propId, "2027-04", OWNER)).thenReturn(new OwnerCalendarResponse(
				propId, "Deodar Crest", "2027-04", List.of(), List.of(), List.of()));
		assertThat(ownerCtrl.calendar(propId, "2027-04", OWNER).getBody().month()).isEqualTo("2027-04");
		OwnerBlockRequest blockReq = new OwnerBlockRequest(
				UUID.randomUUID(), LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12), "Family stay");
		when(ownerSvc.createOwnerBlock(blockReq, OWNER)).thenReturn(List.of());
		assertThat(ownerCtrl.createBlock(blockReq, OWNER).getStatusCode()).isEqualTo(HttpStatus.CREATED);
		UUID blockId = UUID.randomUUID();
		assertThat(ownerCtrl.deleteBlock(blockId, OWNER).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

		// AdminBookingController
		AdminManualBookingService manualSvc = mock(AdminManualBookingService.class);
		AdminBookingController adminCtrl = new AdminBookingController(manualSvc);
		when(manualSvc.listBookings(propId, BookingStatus.CONFIRMED)).thenReturn(List.of());
		assertThat(adminCtrl.listBookings(propId, BookingStatus.CONFIRMED).getBody()).isEmpty();
		AdminManualBookingRequest manualReq = new AdminManualBookingRequest(
				UUID.randomUUID(), "+919876543210", "Guest", "g@test.in",
				LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12),
				2, 0, 0, null, null, "Uttarakhand", 180);
		BookingHoldResponse manualRes = new BookingHoldResponse(
				UUID.randomUUID(), "HS-WA1", BookingStatus.PENDING, BookingSource.WHATSAPP,
				180, "order_wa", "rzp_test", 1000000L, new BigDecimal("10000"), Instant.now(), "https://rzp.io/i/1");
		when(manualSvc.createManualWhatsappBooking(manualReq, ACTOR)).thenReturn(manualRes);
		assertThat(adminCtrl.createManualBooking(manualReq, ADMIN).getStatusCode()).isEqualTo(HttpStatus.CREATED);

		// AdminBookingCancellationController
		BookingCancellationService cancelSvc = mock(BookingCancellationService.class);
		AdminBookingCancellationController cancelCtrl = new AdminBookingCancellationController(cancelSvc);
		when(cancelSvc.cancelBooking("HS-1", ACTOR)).thenReturn(new BookingCancellationResponse(
				"HS-1", BookingStatus.CANCELLED, "FULL_GT_14D", new BigDecimal("10000"), "rfnd_1"));
		assertThat(cancelCtrl.cancel("HS-1", ADMIN).getBody().status()).isEqualTo(BookingStatus.CANCELLED);

		// RazorpayWebhookController
		BookingConfirmationService confirmSvc = mock(BookingConfirmationService.class);
		RazorpayWebhookController whCtrl = new RazorpayWebhookController(confirmSvc);
		assertThat(whCtrl.handleWebhook("sig", "{}").getStatusCode()).isEqualTo(HttpStatus.OK);
		verify(confirmSvc).processRazorpayWebhook("{}", "sig");
	}
}
