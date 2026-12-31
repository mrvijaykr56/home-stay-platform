package com.homestay.pricing.repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.pricing.entity.PricingOverrideEntity;

public interface PricingOverrideRepository extends JpaRepository<PricingOverrideEntity, UUID> {

	List<PricingOverrideEntity> findByUnitId(UUID unitId);

	@Query(value = """
			SELECT * FROM pricing_overrides po
			WHERE po.unit_id = :unitId
			ORDER BY lower(po.override_dates) ASC
			""", nativeQuery = true)
	List<PricingOverrideEntity> findByUnitIdOrderByStart(@Param("unitId") UUID unitId);

	@Query(value = """
			SELECT * FROM pricing_overrides po
			WHERE po.unit_id = :unitId
			  AND po.override_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			ORDER BY lower(po.override_dates) ASC
			""", nativeQuery = true)
	List<PricingOverrideEntity> findOverlappingOverrides(
			@Param("unitId") UUID unitId,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);

	@Query(value = """
			SELECT * FROM pricing_overrides po
			WHERE po.unit_id IN (:unitIds)
			  AND po.override_dates && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
			ORDER BY po.unit_id ASC, lower(po.override_dates) ASC
			""", nativeQuery = true)
	List<PricingOverrideEntity> findOverlappingOverridesByUnitIds(
			@Param("unitIds") Collection<UUID> unitIds,
			@Param("checkIn") LocalDate checkIn,
			@Param("checkOut") LocalDate checkOut);
}
