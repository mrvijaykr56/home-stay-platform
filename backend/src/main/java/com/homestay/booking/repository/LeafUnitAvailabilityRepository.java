package com.homestay.booking.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.booking.entity.AvailabilityBlockEntity;

/**
 * Leaf-Unit inventory availability queries using half-open [check_in, check_out) DATERANGE semantics.
 */
public interface LeafUnitAvailabilityRepository extends JpaRepository<AvailabilityBlockEntity, UUID> {

	@Query(value = """
			SELECT u.id FROM units u
			JOIN properties p ON p.id = u.property_id
			WHERE p.is_published = TRUE
			  AND u.is_active = TRUE
			  AND u.max_guests >= :totalGuests
			  AND (
			    (
			      u.unit_type = 'ROOM'
			      AND NOT EXISTS (
			        SELECT 1 FROM availability_blocks ab
			        WHERE ab.unit_id = u.id
			          AND ab.stay_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			      )
			      AND NOT EXISTS (
			        SELECT 1 FROM bookings b
			        WHERE b.status = 'PENDING'
			          AND b.expires_at > NOW()
			          AND (b.unit_id = u.id OR (u.parent_unit_id IS NOT NULL AND b.unit_id = u.parent_unit_id))
			          AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			      )
			    )
			    OR (
			      u.unit_type = 'ENTIRE_VILLA'
			      AND EXISTS (
			        SELECT 1 FROM units r
			        WHERE r.parent_unit_id = u.id
			          AND r.unit_type = 'ROOM'
			          AND r.is_active = TRUE
			      )
			      AND NOT EXISTS (
			        SELECT 1 FROM units r
			        WHERE r.parent_unit_id = u.id
			          AND r.unit_type = 'ROOM'
			          AND r.is_active = TRUE
			          AND (
			            EXISTS (
			              SELECT 1 FROM availability_blocks ab
			              WHERE ab.unit_id = r.id
			                AND ab.stay_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			            )
			            OR EXISTS (
			              SELECT 1 FROM bookings b
			              WHERE b.status = 'PENDING'
			                AND b.expires_at > NOW()
			                AND (b.unit_id = r.id OR b.unit_id = u.id)
			                AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			            )
			          )
			      )
			    )
			  )
			""", nativeQuery = true)
	List<UUID> findAvailableUnitIds(
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut,
			@Param("totalGuests") int totalGuests);

	@Query(value = """
			SELECT CASE WHEN (
			  (
			    u.unit_type = 'ROOM'
			    AND NOT EXISTS (
			      SELECT 1 FROM availability_blocks ab
			      WHERE ab.unit_id = u.id
			        AND ab.stay_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			    )
			    AND NOT EXISTS (
			      SELECT 1 FROM bookings b
			      WHERE b.status = 'PENDING'
			        AND b.expires_at > NOW()
			        AND (b.unit_id = u.id OR (u.parent_unit_id IS NOT NULL AND b.unit_id = u.parent_unit_id))
			        AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			    )
			  )
			  OR (
			    u.unit_type = 'ENTIRE_VILLA'
			    AND EXISTS (
			      SELECT 1 FROM units r
			      WHERE r.parent_unit_id = u.id
			        AND r.unit_type = 'ROOM'
			        AND r.is_active = TRUE
			    )
			    AND NOT EXISTS (
			      SELECT 1 FROM units r
			      WHERE r.parent_unit_id = u.id
			        AND r.unit_type = 'ROOM'
			        AND r.is_active = TRUE
			        AND (
			          EXISTS (
			            SELECT 1 FROM availability_blocks ab
			            WHERE ab.unit_id = r.id
			              AND ab.stay_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			          )
			          OR EXISTS (
			            SELECT 1 FROM bookings b
			            WHERE b.status = 'PENDING'
			              AND b.expires_at > NOW()
			              AND (b.unit_id = r.id OR b.unit_id = u.id)
			              AND daterange(b.check_in, b.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			          )
			        )
			    )
			  )
			) THEN TRUE ELSE FALSE END
			FROM units u
			WHERE u.id = :unitId AND u.is_active = TRUE
			""", nativeQuery = true)
	Boolean isUnitAvailable(
			@Param("unitId") UUID unitId,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);
}
