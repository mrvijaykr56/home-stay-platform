package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.dto.AdminManualBookingRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.AdminManualBookingService;
import com.homestay.booking.service.BookingHoldService;

class AdminManualBookingServiceTest {

	@Test
	void createManualWhatsappBookingAndListBookingsCoverAllBranches() {
		UserRepository userRepo = mock(UserRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		BookingHoldService holdSvc = mock(BookingHoldService.class);
		OutboxEventRepository outboxRepo = mock(OutboxEventRepository.class);
		TransactionTemplate tx = mock(TransactionTemplate.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);

		when(tx.execute(any())).thenAnswer(inv -> {
			org.springframework.transaction.support.TransactionCallback<?> cb = inv.getArgument(0);
			return cb.doInTransaction(null);
		});

		AdminManualBookingService svc = new AdminManualBookingService(
				userRepo, bookingRepo, propRepo, unitRepo, holdSvc, outboxRepo, tx, audit);

		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		UUID guestId = UUID.randomUUID();
		UUID bookingId = UUID.randomUUID();
		UUID actorId = UUID.randomUUID();

		when(userRepo.findByPhone("+919876543210")).thenReturn(Optional.empty());
		when(userRepo.save(any(UserEntity.class))).thenAnswer(inv -> {
			UserEntity u = inv.getArgument(0);
			ReflectionTestUtils.setField(u, "id", guestId);
			return u;
		});

		BookingHoldResponse holdRes = new BookingHoldResponse(
				bookingId, "HS-WA99", BookingStatus.PENDING, BookingSource.WHATSAPP,
				180, "order_wa", "rzp_test", 1000000L, new BigDecimal("10000.00"),
				Instant.now().plusSeconds(10800), "https://rzp.io/i/wa99");
		when(holdSvc.createWhatsappHold(any(), any(), any(), anyInt()))
				.thenReturn(new BookingHoldService.BookingHoldResult(holdRes, false));

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setPropertyId(propId);
		booking.setUnitId(unitId);
		booking.setGuestId(guestId);
		booking.setBookingCode("HS-WA99");
		booking.setCheckIn(LocalDate.of(2027, 4, 10));
		booking.setCheckOut(LocalDate.of(2027, 4, 12));
		booking.setStatus(BookingStatus.PENDING);
		booking.setSource(BookingSource.WHATSAPP);
		booking.setHoldTtlMinutes(180);
		booking.setTotalPayable(new BigDecimal("10000.00"));
		when(bookingRepo.findById(bookingId)).thenReturn(Optional.of(booking));

		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Deodar Crest");
		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(outboxRepo.save(any(OutboxEventEntity.class))).thenAnswer(inv -> inv.getArgument(0));

		AdminManualBookingRequest req = new AdminManualBookingRequest(
				unitId, "9876543210", "Priya", "p@test.in",
				LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12),
				2, 0, 0, null, null, "Uttarakhand", 180);
		assertThat(svc.createManualWhatsappBooking(req, actorId).bookingCode()).isEqualTo("HS-WA99");

		// listBookings with property filter, status filter, and empty result
		when(bookingRepo.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(booking));
		when(bookingRepo.findByPropertyIdOrderByCreatedAtDesc(propId)).thenReturn(List.of(booking));
		when(propRepo.findAllById(List.of(propId))).thenReturn(List.of(prop));
		UnitEntity unit = new UnitEntity();
		ReflectionTestUtils.setField(unit, "id", unitId);
		unit.setName("Entire Villa");
		when(unitRepo.findAllById(List.of(unitId))).thenReturn(List.of(unit));
		UserEntity guest = new UserEntity();
		ReflectionTestUtils.setField(guest, "id", guestId);
		guest.setFullName("Priya");
		guest.setPhone("+919876543210");
		when(userRepo.findAllById(List.of(guestId))).thenReturn(List.of(guest));

		assertThat(svc.listBookings(null, null)).hasSize(1);
		assertThat(svc.listBookings(propId, BookingStatus.PENDING)).hasSize(1);
		assertThat(svc.listBookings(propId, BookingStatus.CONFIRMED)).isEmpty();
	}
}
