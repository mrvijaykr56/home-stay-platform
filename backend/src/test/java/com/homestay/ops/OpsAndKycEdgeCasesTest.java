package com.homestay.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.notification.repository.OutboxEventRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.ops.service.GuestKycService;
import com.homestay.ops.service.OpsService;

class OpsAndKycEdgeCasesTest {

	@Test
	void guestKycServiceAndOpsServiceCoverAllValidationAndErrorPaths() {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		GuestKycRepository kycRepo = mock(GuestKycRepository.class);
		ObjectStorageAdapter storage = mock(ObjectStorageAdapter.class);
		GuestKycService kycSvc = new GuestKycService(bookingRepo, kycRepo, storage);

		UUID guestId = UUID.randomUUID();
		UUID otherId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		AuthenticatedUser guest = new AuthenticatedUser(guestId, UserRole.GUEST, "+919876543210", null);
		AuthenticatedUser other = new AuthenticatedUser(otherId, UserRole.GUEST, "+919000000000", null);
		AuthenticatedUser admin = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@t.in");

		when(bookingRepo.findByBookingCode("MISS")).thenReturn(Optional.empty());
		assertThatThrownBy(() -> kycSvc.uploadKyc("MISS", "G", GuestIdType.AADHAAR, false, null, guest))
				.isInstanceOf(ResourceNotFoundException.class);

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", UUID.randomUUID());
		booking.setBookingCode("HS-1");
		booking.setGuestId(guestId);
		booking.setPropertyId(propId);
		booking.setStatus(BookingStatus.CANCELLED);
		when(bookingRepo.findByBookingCode("HS-1")).thenReturn(Optional.of(booking));

		MockMultipartFile empty = new MockMultipartFile("file", "a.png", "image/png", new byte[0]);
		MockMultipartFile png = new MockMultipartFile("file", "a.png", "image/png",
				new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});

		assertThatThrownBy(() -> kycSvc.uploadKyc("HS-1", "G", GuestIdType.AADHAAR, false, png, other))
				.isInstanceOf(ForbiddenException.class);
		assertThatThrownBy(() -> kycSvc.uploadKyc("HS-1", "   ", GuestIdType.AADHAAR, false, png, guest))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> kycSvc.uploadKyc("HS-1", "G", GuestIdType.AADHAAR, false, empty, guest))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> kycSvc.uploadKyc("HS-1", "G", GuestIdType.AADHAAR, false, png, guest))
				.isInstanceOf(BadRequestException.class);

		// OpsService inspection photo upload & empty guard
		PropertyCaretakerRepository ctRepo = mock(PropertyCaretakerRepository.class);
		OpsService opsSvc = new OpsService(
				ctRepo, mock(PropertyRepository.class), mock(UnitRepository.class),
				mock(MealPlanRepository.class), bookingRepo, kycRepo, kycSvc,
				mock(UserRepository.class), storage, mock(OutboxEventRepository.class),
				mock(AdminAuditLogger.class));

		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-1", empty, admin))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-1", png, admin))
				.isInstanceOf(BadRequestException.class);
		booking.setStatus(BookingStatus.CONFIRMED);
		assertThat(opsSvc.uploadInspectionPhoto("HS-1", png, admin).bookingCode()).isEqualTo("HS-1");
		assertThat(opsSvc.uploadInspectionPhoto("HS-1", png, admin).objectKey()).startsWith("inspections/");

		AuthenticatedUser unassigned = new AuthenticatedUser(UUID.randomUUID(), UserRole.CARETAKER, "+919111111111", null);
		when(ctRepo.existsByIdPropertyIdAndIdCaretakerId(propId, unassigned.userId())).thenReturn(false);
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-1", png, unassigned))
				.isInstanceOf(ForbiddenException.class);
	}
}
