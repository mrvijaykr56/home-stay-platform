package com.homestay.finance.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;

public interface InvoiceRepository extends JpaRepository<InvoiceEntity, UUID> {

	List<InvoiceEntity> findByBookingIdOrderByIssuedAtAsc(UUID bookingId);

	Optional<InvoiceEntity> findFirstByBookingIdOrderByIssuedAtAsc(UUID bookingId);

	Optional<InvoiceEntity> findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(
			UUID bookingId, InvoiceType invoiceType);

	List<InvoiceEntity> findAllByOrderByIssuedAtDesc();

	List<InvoiceEntity> findByIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtDesc(
			Instant startInclusive, Instant endExclusive);

	long countByFinancialYear(String financialYear);

	@Query(value = "SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext('invoice_fy_' || :fy))) AS lock_acquired", nativeQuery = true)
	Integer lockFinancialYearSequence(@Param("fy") String financialYear);
}
