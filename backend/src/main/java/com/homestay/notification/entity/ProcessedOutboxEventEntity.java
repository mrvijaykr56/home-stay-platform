package com.homestay.notification.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "processed_outbox_events")
public class ProcessedOutboxEventEntity {

	@Id
	@Column(name = "outbox_id", nullable = false)
	private UUID outboxId;

	@Column(name = "event_type", nullable = false, length = 80)
	private String eventType;

	@Column(name = "processed_at", nullable = false)
	private Instant processedAt = Instant.now();

	public UUID getOutboxId() {
		return outboxId;
	}

	public void setOutboxId(UUID outboxId) {
		this.outboxId = outboxId;
	}

	public String getEventType() {
		return eventType;
	}

	public void setEventType(String eventType) {
		this.eventType = eventType;
	}

	public Instant getProcessedAt() {
		return processedAt;
	}

	public void setProcessedAt(Instant processedAt) {
		this.processedAt = processedAt;
	}
}
