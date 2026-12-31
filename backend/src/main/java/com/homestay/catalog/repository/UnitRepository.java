package com.homestay.catalog.repository;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.catalog.entity.UnitEntity;

public interface UnitRepository extends JpaRepository<UnitEntity, UUID> {

	List<UnitEntity> findByPropertyIdOrderByUnitTypeAscNameAsc(UUID propertyId);

	List<UnitEntity> findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(UUID propertyId);

	List<UnitEntity> findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(List<UUID> propertyIds);

	List<UnitEntity> findByParentUnitIdAndActiveTrueOrderByIdAsc(UUID parentUnitId);

	boolean existsByParentUnitId(UUID parentUnitId);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT u FROM UnitEntity u WHERE u.id IN :ids ORDER BY u.id ASC")
	List<UnitEntity> lockUnitsByIdsOrderByIdAsc(@Param("ids") List<UUID> ids);
}
