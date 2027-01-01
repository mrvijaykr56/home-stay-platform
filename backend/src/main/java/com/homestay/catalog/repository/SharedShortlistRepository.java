package com.homestay.catalog.repository;

import com.homestay.catalog.entity.SharedShortlistEntity;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SharedShortlistRepository extends JpaRepository<SharedShortlistEntity, UUID> {

	Optional<SharedShortlistEntity> findByShareToken(String shareToken);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT s FROM SharedShortlistEntity s WHERE s.shareToken = :token")
	Optional<SharedShortlistEntity> findByShareTokenForUpdate(@Param("token") String token);
}
