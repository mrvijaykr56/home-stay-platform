package com.homestay.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.ops.dto.OpsCheckoutRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.homestay.ops.entity.GuestKycEntity;
import com.homestay.ops.entity.PropertyCaretakerEntity;
import com.homestay.ops.entity.PropertyCaretakerId;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.ops.service.GuestKycService;
import com.homestay.ops.service.OpsService;

class OpsServiceRemainingBranchesTest {

	@Test
	void coversListCaretakersTodayRosterCheckinAndCheckoutBranches() {
		PropertyCaretakerRepository ctRepo = mock(PropertyCaretakerRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		MealPlanRepository mealRepo = mock(MealPlanRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		GuestKycRepository kycRepo = mock(GuestKycRepository.class);
		GuestKycService kycSvc = mock(GuestKycService.class);
		UserRepository userRepo = mock(UserRepository.class);
		ObjectStorageAdapter storage = mock(ObjectStorageAdapter.class);
		OutboxEventRepository outboxRepo = mock(OutboxEventRepository.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);

		OpsService svc = new OpsService(
				ctRepo, propRepo, unitRepo, mealRepo, bookingRepo, kycRepo, kycSvc,
				userRepo, storage, outboxRepo, audit);

		UUID propId = UUID.randomUUID();
		UUID ctId = UUID.randomUUID();
		UUID bookingId = UUID.randomUUID();
		AuthenticatedUser admin = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@t.in");
		AuthenticatedUser ct = new AuthenticatedUser(ctId, UserRole.CARETAKER, "+919711100201", null);

		// listCaretakers empty + populated
		when(propRepo.existsById(propId)).thenReturn(true);
		when(ctRepo.findByIdPropertyId(propId)).thenReturn(List.of());
		assertThat(svc.listCaretakers(propId)).isEmpty();

		PropertyCaretakerEntity link = new PropertyCaretakerEntity();
		link.setId(new PropertyCaretakerId(propId, ctId));
		when(ctRepo.findByIdPropertyId(propId)).thenReturn(List.of(link));
		UserEntity ctUser = new UserEntity();
		ReflectionTestUtils.setField(ctUser, "id", ctId);
		ctUser.setFullName("Bhim Singh");
		ctUser.setPhone("+919711100201");
		when(userRepo.findAllById(List.of(ctId))).thenReturn(List.of(ctUser));
		assertThat(svc.listCaretakers(propId)).hasSize(1);

		// getTodayRoster empty for caretaker with no assignments
		when(ctRepo.findByIdCaretakerId(ctId)).thenReturn(List.of());
		assertThat(svc.getTodayRoster(null, null, ct).arrivals()).isEmpty();

		// getTodayRoster for admin with empty bookings
		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Deodar Crest");
		when(propRepo.findAll()).thenReturn(List.of(prop));
		when(propRepo.findAllById(List.of(propId))).thenReturn(List.of(prop));
		when(bookingRepo.findByPropertyIdInAndCheckInAndStatusInOrderByBookingCodeAsc(any(), any(), any()))
				.thenReturn(List.of());
		when(bookingRepo.findByPropertyIdInAndCheckOutAndStatusInOrderByBookingCodeAsc(any(), any(), any()))
				.thenReturn(List.of());
		when(bookingRepo.findByPropertyIdInAndCheckInLessThanEqualAndCheckOutGreaterThanAndStatusIn(any(), any(), any(), any()))
				.thenReturn(List.of());
		assertThat(svc.getTodayRoster(LocalDate.of(2027, 4, 10), null, admin).departures()).isEmpty();

		// markCheckedIn guards
		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setPropertyId(propId);
		booking.setUnitId(UUID.randomUUID());
		booking.setGuestId(UUID.randomUUID());
		booking.setBookingCode("HS-OPS");
		booking.setStatus(BookingStatus.PENDING);
		when(bookingRepo.findByBookingCodeForUpdate("HS-OPS")).thenReturn(Optional.of(booking));
		assertThatThrownBy(() -> svc.markCheckedIn("HS-OPS", admin)).isInstanceOf(ConflictException.class);

		booking.setStatus(BookingStatus.CONFIRMED);
		when(kycRepo.findByBookingId(bookingId)).thenReturn(List.of());
		assertThatThrownBy(() -> svc.markCheckedIn("HS-OPS", admin)).isInstanceOf(BadRequestException.class);

		GuestKycEntity kyc = new GuestKycEntity();
		ReflectionTestUtils.setField(kyc, "id", UUID.randomUUID());
		kyc.setBookingId(bookingId);
		kyc.setIdType(GuestIdType.AADHAAR);
		kyc.setVerifiedAt(java.time.Instant.now());
		when(kycRepo.findByBookingId(bookingId)).thenReturn(List.of(kyc));
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		assertThat(svc.markCheckedIn("HS-OPS", admin).status()).isEqualTo(BookingStatus.CHECKED_IN);

		// markCheckedOut guards
		booking.setStatus(BookingStatus.CANCELLED);
		OpsCheckoutRequest badReq = new OpsCheckoutRequest(false, true, true, 0, false, null);
		assertThatThrownBy(() -> svc.markCheckedOut("HS-OPS", badReq, admin)).isInstanceOf(ConflictException.class);

		booking.setStatus(BookingStatus.CHECKED_IN);
		assertThatThrownBy(() -> svc.markCheckedOut("HS-OPS", badReq, admin)).isInstanceOf(BadRequestException.class);

		OpsCheckoutRequest okReq = new OpsCheckoutRequest(true, true, true, 4, false, "Clean");
		assertThat(svc.markCheckedOut("HS-OPS", okReq, admin).status()).isEqualTo(BookingStatus.COMPLETED);
	}
}
