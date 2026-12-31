package com.homestay.notification.repository;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.notification.entity.ProcessedOutboxEventEntity;

public interface ProcessedOutboxEventRepository extends JpaRepository<ProcessedOutboxEventEntity, UUID> {
}
