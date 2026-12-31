package com.homestay.catalog.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.catalog.entity.MealPlanEntity;

public interface MealPlanRepository extends JpaRepository<MealPlanEntity, UUID> {

	List<MealPlanEntity> findByPropertyIdOrderByNameAsc(UUID propertyId);

	List<MealPlanEntity> findByPropertyIdAndActiveTrueOrderByNameAsc(UUID propertyId);
}
