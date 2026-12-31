package com.homestay.notification.repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.enums.OutboxStatus;

public interface OutboxEventRepository extends JpaRepository<OutboxEventEntity, UUID> {

	List<OutboxEventEntity> findByStatusOrderByCreatedAtAsc(OutboxStatus status);

	@Query(value = """
			SELECT * FROM outbox_events
			WHERE status = 'PENDING'
			ORDER BY created_at ASC
			LIMIT :batchSize
			FOR UPDATE SKIP LOCKED
			""", nativeQuery = true)
	List<OutboxEventEntity> claimPendingBatch(@Param("batchSize") int batchSize);

	long countByStatusAndCreatedAtBefore(OutboxStatus status, Instant cutoff);
}
