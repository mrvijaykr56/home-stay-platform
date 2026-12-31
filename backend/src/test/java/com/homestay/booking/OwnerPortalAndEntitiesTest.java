package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.repository.PayoutLedgerRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.entity.BookingRefundEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.RefundStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.booking.service.OwnerPortalService;

class OwnerPortalAndEntitiesTest {

	@Test
	void ownerPortalServiceHandlesEmptyDashboardMonthParsingAndValidation() {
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
		AuthenticatedUser owner = new AuthenticatedUser(ownerId, UserRole.OWNER, "+919811100101", "o@t.in");
		when(userRepo.findById(ownerId)).thenReturn(Optional.empty());
		when(propertyRepositoryOr(propRepo, ownerId)).thenReturn(List.of());

		assertThat(svc.getDashboard(owner).propertyCount()).isZero();
		YearMonth currentIstMonth = YearMonth.now(ZoneId.of("Asia/Kolkata"));
		assertThat(OwnerPortalService.parseMonthOrCurrent("2027-04")).isEqualTo(YearMonth.of(2027, 4));
		assertThat(OwnerPortalService.parseMonthOrCurrent(null)).isEqualTo(currentIstMonth);
		assertThat(OwnerPortalService.parseMonthOrCurrent("   ")).isEqualTo(currentIstMonth);
		assertThatThrownBy(() -> OwnerPortalService.parseMonthOrCurrent("bad-month"))
				.isInstanceOf(BadRequestException.class);

		OwnerBlockRequest badDates = new OwnerBlockRequest(
				UUID.randomUUID(), LocalDate.of(2027, 4, 12), LocalDate.of(2027, 4, 10), "Invalid");
		assertThatThrownBy(() -> svc.createOwnerBlock(badDates, owner))
				.isInstanceOf(BadRequestException.class);

		UUID missingBlock = UUID.randomUUID();
		when(blockRepo.findById(missingBlock)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.deleteOwnerBlock(missingBlock, owner))
				.isInstanceOf(ResourceNotFoundException.class);
	}

	private static List<com.homestay.catalog.entity.PropertyEntity> propertyRepositoryOr(
			PropertyRepository repo, UUID ownerId) {
		return repo.findByOwnerIdOrderByCreatedAtDesc(ownerId);
	}

	@Test
	void bookingAndRefundEntitiesRoundTripAllFields() {
		UUID id = UUID.randomUUID();
		BookingRefundEntity refund = new BookingRefundEntity();
		refund.setId(id);
		refund.setBookingId(id);
		refund.setCancellationTier("FULL_GT_14D");
		refund.setRefundAmount(new BigDecimal("10000.00"));
		refund.setRazorpayRefundId("rfnd_123");
		refund.setStatus(RefundStatus.PROCESSED);
		refund.setInitiatedBy(id);
		refund.onCreate();
		assertThat(refund.getId()).isEqualTo(id);
		assertThat(refund.getBookingId()).isEqualTo(id);
		assertThat(refund.getCancellationTier()).isEqualTo("FULL_GT_14D");
		assertThat(refund.getRefundAmount()).isEqualByComparingTo("10000.00");
		assertThat(refund.getRazorpayRefundId()).isEqualTo("rfnd_123");
		assertThat(refund.getStatus()).isEqualTo(RefundStatus.PROCESSED);
		assertThat(refund.getInitiatedBy()).isEqualTo(id);
		assertThat(refund.getCreatedAt()).isNotNull();

		AvailabilityBlockEntity block = new AvailabilityBlockEntity();
		block.setUnitId(id);
		block.setStayDates(new LocalDateRange(LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12)));
		block.setBlockType(BlockType.OWNER_BLOCK);
		block.setBookingId(id);
		block.setReason("Maintenance");
		assertThat(block.getReason()).isEqualTo("Maintenance");
		assertThat(block.getBlockType()).isEqualTo(BlockType.OWNER_BLOCK);

		BookingEntity booking = new BookingEntity();
		booking.setIdempotencyKey("idem-1");
		booking.setMealPlanId(id);
		booking.setCouponId(id);
		booking.setPets(1);
		booking.setExtraGuestTotal(BigDecimal.ONE);
		booking.setMealTotal(BigDecimal.TEN);
		booking.setDiscountAmount(BigDecimal.ZERO);
		booking.setPaymentLinkUrl("https://rzp.io/i/1");
		booking.setExpiresAt(Instant.now());
		assertThat(booking.getIdempotencyKey()).isEqualTo("idem-1");
		assertThat(booking.getMealPlanId()).isEqualTo(id);
		assertThat(booking.getCouponId()).isEqualTo(id);
		assertThat(booking.getPets()).isEqualTo(1);
		assertThat(booking.getExtraGuestTotal()).isEqualByComparingTo("1");
		assertThat(booking.getMealTotal()).isEqualByComparingTo("10");
		assertThat(booking.getDiscountAmount()).isEqualByComparingTo("0");
		assertThat(booking.getPaymentLinkUrl()).isEqualTo("https://rzp.io/i/1");
		assertThat(booking.getExpiresAt()).isNotNull();
	}
}
