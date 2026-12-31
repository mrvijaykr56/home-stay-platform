package com.homestay.notification.service;

import com.homestay.common.config.OutboxProperties;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import com.homestay.notification.RabbitMqTopologyConfig;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.enums.OutboxStatus;
import com.homestay.notification.repository.OutboxEventRepository;

/**
 * Relays transactional outbox events to RabbitMQ without dual-write risks inside HTTP handlers.
 */
@Service
public class OutboxPollerService {

	private static final Logger log = LoggerFactory.getLogger(OutboxPollerService.class);

	private final OutboxEventRepository outboxRepository;
	private final RabbitTemplate rabbitTemplate;
	private final ObjectMapper objectMapper;
	private final OutboxProperties outboxProperties;
	private final TransactionTemplate transactionTemplate;

	public OutboxPollerService(
			OutboxEventRepository outboxRepository,
			RabbitTemplate rabbitTemplate,
			ObjectMapper objectMapper,
			OutboxProperties outboxProperties,
			TransactionTemplate transactionTemplate) {
		this.outboxRepository = outboxRepository;
		this.rabbitTemplate = rabbitTemplate;
		this.objectMapper = objectMapper;
		this.outboxProperties = outboxProperties;
		this.transactionTemplate = transactionTemplate;
	}

	@Scheduled(fixedDelayString = "${app.outbox.poll-ms:5000}")
	public void pollScheduled() {
		publishPendingEvents();
	}

	public int publishPendingEvents() {
		Integer publishedCount = transactionTemplate.execute(status -> {
			List<OutboxEventEntity> batch = outboxRepository.claimPendingBatch(outboxProperties.getBatchSize());
			int published = 0;
			for (OutboxEventEntity event : batch) {
				try {
					Map<String, Object> envelope = new LinkedHashMap<>();
					envelope.put("outboxId", event.getId().toString());
					envelope.put("aggregateType", event.getAggregateType());
					envelope.put("aggregateId", event.getAggregateId().toString());
					envelope.put("eventType", event.getEventType());
					envelope.put("payload", event.getPayload());

					String json = objectMapper.writeValueAsString(envelope);
					String routingKey = event.getAggregateType().toLowerCase(Locale.ROOT)
							+ "."
							+ event.getEventType().toLowerCase(Locale.ROOT);

					rabbitTemplate.convertAndSend(RabbitMqTopologyConfig.EXCHANGE_EVENTS, routingKey, json);
					event.setStatus(OutboxStatus.PUBLISHED);
					event.setPublishedAt(Instant.now());
					outboxRepository.save(event);
					published++;
				}
				catch (RuntimeException ex) {
					int nextRetry = event.getRetryCount() + 1;
					event.setRetryCount(nextRetry);
					if (nextRetry >= outboxProperties.getMaxRetries()) {
						event.setStatus(OutboxStatus.FAILED);
					}
					outboxRepository.save(event);
					log.warn("Failed publishing outbox event {} (attempt {}): {}",
							event.getId(), nextRetry, ex.getMessage());
				}
			}
			return published;
		});
		return publishedCount != null ? publishedCount : 0;
	}
}
