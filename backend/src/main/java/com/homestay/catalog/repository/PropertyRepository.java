package com.homestay.catalog.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.catalog.entity.PropertyEntity;

public interface PropertyRepository extends JpaRepository<PropertyEntity, UUID> {

	List<PropertyEntity> findByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

	Optional<PropertyEntity> findBySlug(String slug);

	Optional<PropertyEntity> findBySlugAndPublishedTrue(String slug);

	boolean existsBySlug(String slug);

	boolean existsBySlugAndIdNot(String slug, UUID id);

	Page<PropertyEntity> findByPublishedTrue(Pageable pageable);

	Page<PropertyEntity> findByCityIgnoreCaseAndPublishedTrue(String city, Pageable pageable);
}
