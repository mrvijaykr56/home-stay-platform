package com.homestay.catalog.repository;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.catalog.entity.CouponEntity;

public interface CouponRepository extends JpaRepository<CouponEntity, UUID> {

	Optional<CouponEntity> findByCodeIgnoreCase(String code);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT c FROM CouponEntity c WHERE c.id = :id")
	Optional<CouponEntity> findByIdForUpdate(@Param("id") UUID id);

	boolean existsByCodeIgnoreCase(String code);

	boolean existsByCodeIgnoreCaseAndIdNot(String code, UUID id);
}
