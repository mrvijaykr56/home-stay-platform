package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.exception.BadRequestException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.HoldExpirySweeper;
import com.homestay.booking.service.LeafUnitResolver;

class BookingHelpersAndSweeperTest {

	@Test
	void leafUnitResolverHandlesRoomEntireVillaAndMissingChildren() {
		UnitRepository unitRepo = mock(UnitRepository.class);
		LeafUnitResolver resolver = new LeafUnitResolver(unitRepo);

		UUID villaId = UUID.fromString("00000000-0000-0000-0000-000000000001");
		UUID roomAId = UUID.fromString("00000000-0000-0000-0000-000000000003");
		UUID roomBId = UUID.fromString("00000000-0000-0000-0000-000000000002");

		UnitEntity room = new UnitEntity();
		ReflectionTestUtils.setField(room, "id", roomAId);
		room.setUnitType(UnitType.ROOM);
		room.setParentUnitId(villaId);
		LeafUnitResolver.ResolvedLeafUnits roomRes = resolver.resolve(room);
		assertThat(roomRes.leafRoomIdsAsc()).containsExactly(roomAId);
		assertThat(roomRes.relatedBookingUnitIds()).containsExactly(villaId, roomAId);

		UnitEntity villa = new UnitEntity();
		ReflectionTestUtils.setField(villa, "id", villaId);
		villa.setUnitType(UnitType.ENTIRE_VILLA);
		UnitEntity childA = new UnitEntity();
		ReflectionTestUtils.setField(childA, "id", roomAId);
		UnitEntity childB = new UnitEntity();
		ReflectionTestUtils.setField(childB, "id", roomBId);

		when(unitRepo.findByParentUnitIdAndActiveTrueOrderByIdAsc(villaId)).thenReturn(List.of(childA, childB));
		LeafUnitResolver.ResolvedLeafUnits villaRes = resolver.resolve(villa);
		assertThat(villaRes.leafRoomIdsAsc()).containsExactly(roomBId, roomAId);
		assertThat(villaRes.relatedBookingUnitIds()).containsExactly(villaId, roomBId, roomAId);

		when(unitRepo.findByParentUnitIdAndActiveTrueOrderByIdAsc(villaId)).thenReturn(List.of());
		assertThatThrownBy(() -> resolver.resolve(villa)).isInstanceOf(BadRequestException.class);
	}

	@Test
	void holdExpirySweeperMarksStaleHoldsExpiredPerBookingTransaction() {
		BookingRepository bookingRepo = mock(BookingRepository.class);
		org.springframework.transaction.support.TransactionTemplate tx =
				new org.springframework.transaction.support.TransactionTemplate(
						mock(org.springframework.transaction.PlatformTransactionManager.class));

		HoldExpirySweeper sweeper = new HoldExpirySweeper(bookingRepo, tx);

		UUID bookingId = UUID.randomUUID();
		BookingEntity stale = new BookingEntity();
		ReflectionTestUtils.setField(stale, "id", bookingId);
		stale.setUnitId(UUID.randomUUID());
		stale.setCheckIn(LocalDate.of(2027, 4, 10));
		stale.setCheckOut(LocalDate.of(2027, 4, 12));
		stale.setStatus(BookingStatus.PENDING);

		when(bookingRepo.findByStatusAndExpiresAtBefore(any(BookingStatus.class), any(Instant.class)))
				.thenReturn(List.of(stale));
		when(bookingRepo.findByIdForUpdate(bookingId)).thenReturn(Optional.of(stale));

		int count = sweeper.expireStaleHolds();
		assertThat(count).isEqualTo(1);
		assertThat(stale.getStatus()).isEqualTo(BookingStatus.EXPIRED);
	}
}
