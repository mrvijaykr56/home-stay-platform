package com.homestay.booking.repository;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;

public interface BookingRepository extends JpaRepository<BookingEntity, UUID> {

	Optional<BookingEntity> findByBookingCode(String bookingCode);

	Optional<BookingEntity> findByIdempotencyKey(String idempotencyKey);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM BookingEntity b WHERE b.bookingCode = :code")
	Optional<BookingEntity> findByBookingCodeForUpdate(@Param("code") String code);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM BookingEntity b WHERE b.razorpayOrderId = :orderId")
	Optional<BookingEntity> findByRazorpayOrderIdForUpdate(@Param("orderId") String orderId);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM BookingEntity b WHERE b.razorpayPaymentLinkId = :linkId")
	Optional<BookingEntity> findByRazorpayPaymentLinkIdForUpdate(@Param("linkId") String linkId);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM BookingEntity b WHERE b.id = :id")
	Optional<BookingEntity> findByIdForUpdate(@Param("id") UUID id);

	Optional<BookingEntity> findByRazorpayPaymentId(String razorpayPaymentId);

	List<BookingEntity> findByStatusAndExpiresAtBefore(BookingStatus status, Instant cutoff);

	@Query(value = """
			SELECT EXISTS (
			  SELECT 1 FROM bookings b
			  WHERE b.status = 'PENDING'
			    AND b.expires_at > NOW()
			    AND b.unit_id IN (:relatedUnitIds)
			    AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			)
			""", nativeQuery = true)
	boolean existsActiveOverlappingHold(
			@Param("relatedUnitIds") List<UUID> relatedUnitIds,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);

	@Query(value = """
			SELECT EXISTS (
			  SELECT 1 FROM bookings b
			  WHERE b.status = 'PENDING'
			    AND b.id <> :excludeBookingId
			    AND b.expires_at > NOW()
			    AND b.unit_id IN (:relatedUnitIds)
			    AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			)
			""", nativeQuery = true)
	boolean existsActiveOverlappingHoldExcluding(
			@Param("excludeBookingId") UUID excludeBookingId,
			@Param("relatedUnitIds") List<UUID> relatedUnitIds,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);

	List<BookingEntity> findAllByOrderByCreatedAtDesc();

	List<BookingEntity> findByPropertyIdOrderByCreatedAtDesc(UUID propertyId);

	@Query("""
			SELECT b FROM BookingEntity b
			WHERE b.propertyId IN :propertyIds
			  AND b.status IN :statuses
			ORDER BY b.checkIn ASC
			""")
	List<BookingEntity> findByPropertyIdInAndStatusInOrderByCheckInAsc(
			@Param("propertyIds") List<UUID> propertyIds,
			@Param("statuses") List<BookingStatus> statuses);

	@Query("""
			SELECT b FROM BookingEntity b
			WHERE b.propertyId IN :propertyIds
			  AND b.checkIn = :checkIn
			  AND b.status IN :statuses
			ORDER BY b.bookingCode ASC
			""")
	List<BookingEntity> findByPropertyIdInAndCheckInAndStatusInOrderByBookingCodeAsc(
			@Param("propertyIds") List<UUID> propertyIds,
			@Param("checkIn") LocalDate checkIn,
			@Param("statuses") List<BookingStatus> statuses);

	@Query("""
			SELECT b FROM BookingEntity b
			WHERE b.propertyId IN :propertyIds
			  AND b.checkOut = :checkOut
			  AND b.status IN :statuses
			ORDER BY b.bookingCode ASC
			""")
	List<BookingEntity> findByPropertyIdInAndCheckOutAndStatusInOrderByBookingCodeAsc(
			@Param("propertyIds") List<UUID> propertyIds,
			@Param("checkOut") LocalDate checkOut,
			@Param("statuses") List<BookingStatus> statuses);

	@Query("""
			SELECT b FROM BookingEntity b
			WHERE b.propertyId IN :propertyIds
			  AND b.checkIn <= :checkInOnOrBefore
			  AND b.checkOut > :checkOutAfter
			  AND b.status IN :statuses
			""")
	List<BookingEntity> findByPropertyIdInAndCheckInLessThanEqualAndCheckOutGreaterThanAndStatusIn(
			@Param("propertyIds") List<UUID> propertyIds,
			@Param("checkInOnOrBefore") LocalDate checkInOnOrBefore,
			@Param("checkOutAfter") LocalDate checkOutAfter,
			@Param("statuses") List<BookingStatus> statuses);

	@Query(value = """
			SELECT * FROM bookings b
			WHERE b.status = 'PENDING'
			  AND b.expires_at > NOW()
			  AND b.unit_id IN (:relatedUnitIds)
			  AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:fromDate AS date), CAST(:toDate AS date), '[)')
			""", nativeQuery = true)
	List<BookingEntity> findActiveHoldsOverlappingRange(
			@Param("relatedUnitIds") List<UUID> relatedUnitIds,
			@Param("fromDate") LocalDate fromDate,
			@Param("toDate") LocalDate toDate);
}
