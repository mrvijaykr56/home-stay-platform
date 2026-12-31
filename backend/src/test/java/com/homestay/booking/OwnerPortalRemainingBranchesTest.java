package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.repository.PayoutLedgerRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.booking.service.OwnerPortalService;

class OwnerPortalRemainingBranchesTest {

	@Test
	void coversCalendarCreateBlockAndDeleteBlockBranches() {
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		AvailabilityBlockRepository blockRepo = mock(AvailabilityBlockRepository.class);
		PayoutLedgerRepository ledgerRepo = mock(PayoutLedgerRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		LeafUnitResolver resolver = mock(LeafUnitResolver.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);

		OwnerPortalService svc = new OwnerPortalService(
				propRepo, unitRepo, bookingRepo, blockRepo, ledgerRepo, userRepo, resolver, audit);

		UUID ownerId = UUID.randomUUID();
		UUID otherId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		UUID unitId = UUID.randomUUID();
		AuthenticatedUser owner = new AuthenticatedUser(ownerId, UserRole.OWNER, "+919811100101", "o@t.in");
		AuthenticatedUser other = new AuthenticatedUser(otherId, UserRole.OWNER, "+919811100199", "x@t.in");

		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setOwnerId(ownerId);
		prop.setName("Deodar Crest");

		UnitEntity unit = new UnitEntity();
		ReflectionTestUtils.setField(unit, "id", unitId);
		unit.setPropertyId(propId);
		unit.setName("Room 1");
		unit.setUnitType(UnitType.ROOM);
		unit.setBaseGuests(2);
		unit.setMaxGuests(3);
		unit.setWeekdayPrice(new BigDecimal("8000"));
		unit.setWeekendPrice(new BigDecimal("10000"));
		unit.setExtraGuestPrice(new BigDecimal("1500"));

		when(propRepo.findById(propId)).thenReturn(Optional.of(prop));
		when(unitRepo.findByPropertyIdOrderByUnitTypeAscNameAsc(propId)).thenReturn(List.of(unit));

		AvailabilityBlockEntity block = new AvailabilityBlockEntity();
		ReflectionTestUtils.setField(block, "id", UUID.randomUUID());
		block.setUnitId(unitId);
		block.setStayDates(new LocalDateRange(LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12)));
		block.setBlockType(BlockType.OWNER_BLOCK);
		block.setReason("Family");
		when(blockRepo.findOverlappingBlocks(any(), any(), any())).thenReturn(List.of(block));

		BookingEntity b = new BookingEntity();
		ReflectionTestUtils.setField(b, "id", UUID.randomUUID());
		b.setPropertyId(propId);
		b.setUnitId(unitId);
		b.setBookingCode("HS-1");
		b.setCheckIn(LocalDate.of(2027, 4, 15));
		b.setCheckOut(LocalDate.of(2027, 4, 17));
		b.setStatus(BookingStatus.CONFIRMED);
		when(bookingRepo.findByPropertyIdInAndStatusInOrderByCheckInAsc(any(), any())).thenReturn(List.of(b));

		// getCalendar happy path + cross-owner IDOR
		assertThat(svc.getCalendar(propId, "2027-04", owner).blocks()).hasSize(1);
		assertThat(svc.getCalendar(propId, "2027-04", owner).bookings()).hasSize(1);
		assertThatThrownBy(() -> svc.getCalendar(propId, "2027-04", other)).isInstanceOf(ForbiddenException.class);

		// createOwnerBlock guards
		OwnerBlockRequest req = new OwnerBlockRequest(
				unitId, LocalDate.of(2027, 4, 20), LocalDate.of(2027, 4, 22), "Personal");
		when(unitRepo.findById(unitId)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.createOwnerBlock(req, owner)).isInstanceOf(ResourceNotFoundException.class);

		when(unitRepo.findById(unitId)).thenReturn(Optional.of(unit));
		when(resolver.resolve(unit)).thenReturn(new LeafUnitResolver.ResolvedLeafUnits(List.of(unitId), List.of(unitId)));
		when(unitRepo.lockUnitsByIdsOrderByIdAsc(List.of(unitId))).thenReturn(List.of(unit));
		when(blockRepo.existsOverlappingBlock(any(), any(), any())).thenReturn(true);
		assertThatThrownBy(() -> svc.createOwnerBlock(req, owner)).isInstanceOf(ConflictException.class);

		when(blockRepo.existsOverlappingBlock(any(), any(), any())).thenReturn(false);
		when(bookingRepo.existsActiveOverlappingHold(any(), any(), any())).thenReturn(true);
		assertThatThrownBy(() -> svc.createOwnerBlock(req, owner)).isInstanceOf(ConflictException.class);

		when(bookingRepo.existsActiveOverlappingHold(any(), any(), any())).thenReturn(false);
		when(blockRepo.save(any(AvailabilityBlockEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		assertThat(svc.createOwnerBlock(req, owner)).hasSize(1);

		// deleteOwnerBlock cannot delete BOOKING block
		UUID bookingBlockId = UUID.randomUUID();
		AvailabilityBlockEntity bookingBlock = new AvailabilityBlockEntity();
		ReflectionTestUtils.setField(bookingBlock, "id", bookingBlockId);
		bookingBlock.setUnitId(unitId);
		bookingBlock.setBlockType(BlockType.BOOKING);
		when(blockRepo.findById(bookingBlockId)).thenReturn(Optional.of(bookingBlock));
		assertThatThrownBy(() -> svc.deleteOwnerBlock(bookingBlockId, owner)).isInstanceOf(BadRequestException.class);
	}
}
