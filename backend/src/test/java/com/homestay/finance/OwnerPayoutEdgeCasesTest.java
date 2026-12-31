package com.homestay.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.security.AuthenticatedUser;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import com.homestay.finance.repository.PayoutLedgerRepository;
import com.homestay.finance.service.OwnerPayoutService;

class OwnerPayoutEdgeCasesTest {

	@Test
	void coversIdorAdminTargetMonthFilterAndEmptyEnrichment() {
		PayoutLedgerRepository ledgerRepo = mock(PayoutLedgerRepository.class);
		OwnerPayoutService svc = new OwnerPayoutService(
				ledgerRepo, mock(BookingRepository.class),
				mock(PropertyRepository.class), mock(UserRepository.class));

		UUID ownerId = UUID.randomUUID();
		UUID otherId = UUID.randomUUID();
		AuthenticatedUser owner = new AuthenticatedUser(ownerId, UserRole.OWNER, "+919811100101", "o@t.in");
		AuthenticatedUser admin = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@t.in");

		assertThatThrownBy(() -> svc.getOwnerPayouts(otherId, null, owner))
				.isInstanceOf(ForbiddenException.class);

		when(ledgerRepo.findByOwnerIdOrderByCreatedAtDesc(ownerId)).thenReturn(List.of());
		assertThat(svc.getOwnerPayouts(null, null, owner).month()).isEqualTo("ALL");
		assertThat(svc.getOwnerPayouts(ownerId, null, admin).ownerId()).isEqualTo(ownerId);

		when(ledgerRepo.findByOwnerIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(
				any(), any(), any())).thenReturn(List.of());
		assertThat(svc.getOwnerPayouts(ownerId, "2027-04", owner).month()).isEqualTo("2027-04");
		assertThat(svc.exportCsv(ownerId, "2027-04", owner)).contains("Booking Code");
		assertThat(svc.enrichLedgerEntries(List.of())).isEmpty();
	}
}
