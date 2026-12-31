package com.homestay.catalog.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.catalog.entity.PropertyMediaEntity;

public interface PropertyMediaRepository extends JpaRepository<PropertyMediaEntity, UUID> {

	List<PropertyMediaEntity> findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(UUID propertyId);

	List<PropertyMediaEntity> findByPropertyIdInOrderByHeroDescDisplayOrderAscCreatedAtAsc(List<UUID> propertyIds);
}
