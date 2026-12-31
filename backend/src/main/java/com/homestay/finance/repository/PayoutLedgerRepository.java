package com.homestay.finance.repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.enums.LedgerEntryType;

public interface PayoutLedgerRepository extends JpaRepository<PayoutLedgerEntity, UUID> {

	List<PayoutLedgerEntity> findByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

	List<PayoutLedgerEntity> findByBookingIdOrderByCreatedAtAsc(UUID bookingId);

	java.util.Optional<PayoutLedgerEntity> findFirstByBookingIdAndEntryTypeOrderByCreatedAtAsc(
			UUID bookingId, LedgerEntryType entryType);

	List<PayoutLedgerEntity> findByOwnerIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(
			UUID ownerId, Instant startInclusive, Instant endExclusive);

	List<PayoutLedgerEntity> findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(
			Instant startInclusive, Instant endExclusive);

	List<PayoutLedgerEntity> findAllByOrderByCreatedAtDesc();
}
