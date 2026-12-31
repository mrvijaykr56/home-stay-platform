package com.homestay.booking.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.booking.entity.AvailabilityBlockEntity;

public interface AvailabilityBlockRepository extends JpaRepository<AvailabilityBlockEntity, UUID> {

	List<AvailabilityBlockEntity> findByUnitId(UUID unitId);

	List<AvailabilityBlockEntity> findByBookingId(UUID bookingId);

	void deleteByBookingId(UUID bookingId);

	@Query(value = """
			SELECT EXISTS (
			  SELECT 1 FROM availability_blocks ab
			  WHERE ab.unit_id IN (:leafUnitIds)
			    AND ab.stay_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			)
			""", nativeQuery = true)
	boolean existsOverlappingBlock(
			@Param("leafUnitIds") List<UUID> leafUnitIds,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);

	@Query(value = """
			SELECT * FROM availability_blocks ab
			WHERE ab.unit_id IN (:unitIds)
			  AND ab.stay_dates && daterange(CAST(:fromDate AS date), CAST(:toDate AS date), '[)')
			ORDER BY lower(ab.stay_dates) ASC
			""", nativeQuery = true)
	List<AvailabilityBlockEntity> findOverlappingBlocks(
			@Param("unitIds") List<UUID> unitIds,
			@Param("fromDate") LocalDate fromDate,
			@Param("toDate") LocalDate toDate);
}
