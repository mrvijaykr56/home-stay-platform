package com.homestay.catalog.repository;

import com.homestay.catalog.entity.PropertyReviewEntity;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PropertyReviewRepository extends JpaRepository<PropertyReviewEntity, UUID> {

	List<PropertyReviewEntity> findByPropertyIdOrderByCreatedAtDesc(UUID propertyId);

	boolean existsByBookingId(UUID bookingId);

	long countByPropertyId(UUID propertyId);

	@Query("""
			SELECT r.propertyId AS propertyId,
			       AVG(r.overallRating) AS avgRating,
			       COUNT(r.id) AS reviewCount
			FROM PropertyReviewEntity r
			WHERE r.propertyId IN :propertyIds
			GROUP BY r.propertyId
			""")
	List<PropertyRatingProjection> summarizeByPropertyIds(@Param("propertyIds") Collection<UUID> propertyIds);

	interface PropertyRatingProjection {
		UUID getPropertyId();

		Double getAvgRating();

		long getReviewCount();
	}
}
