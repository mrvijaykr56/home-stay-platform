package com.homestay.notification.service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.homestay.notification.RabbitMqTopologyConfig;
import com.homestay.notification.entity.ProcessedOutboxEventEntity;
import com.homestay.notification.repository.ProcessedOutboxEventRepository;

@Component
public class NotificationConsumer {

	private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {
	};

	private final ObjectMapper objectMapper;
	private final NotificationDeliveryService deliveryService;
	private final ProcessedOutboxEventRepository processedRepository;

	public NotificationConsumer(
			ObjectMapper objectMapper,
			NotificationDeliveryService deliveryService,
			ProcessedOutboxEventRepository processedRepository) {
		this.objectMapper = objectMapper;
		this.deliveryService = deliveryService;
		this.processedRepository = processedRepository;
	}

	@RabbitListener(queues = RabbitMqTopologyConfig.QUEUE_WHATSAPP)
	public void onWhatsAppEvent(String rawMessage) {
		ParsedEvent parsed = parse(rawMessage);
		if (!claimDeduplication(parsed.outboxId(), parsed.eventType())) {
			return;
		}
		deliveryService.sendWhatsApp(parsed.eventType(), parsed.payload());
	}

	@RabbitListener(queues = RabbitMqTopologyConfig.QUEUE_EMAIL)
	public void onEmailEvent(String rawMessage) {
		ParsedEvent parsed = parse(rawMessage);
		if (!claimDeduplication(emailDedupId(parsed.outboxId()), parsed.eventType())) {
			return;
		}
		deliveryService.sendEmail(parsed.eventType(), parsed.payload());
	}

	private static UUID emailDedupId(UUID outboxId) {
		if (outboxId == null) {
			return null;
		}
		return UUID.nameUUIDFromBytes(("EMAIL:" + outboxId).getBytes(StandardCharsets.UTF_8));
	}

	private boolean claimDeduplication(UUID outboxId, String eventType) {
		if (outboxId == null) {
			return true;
		}
		if (processedRepository.existsById(outboxId)) {
			return false;
		}
		try {
			ProcessedOutboxEventEntity row = new ProcessedOutboxEventEntity();
			row.setOutboxId(outboxId);
			row.setEventType(eventType);
			processedRepository.saveAndFlush(row);
			return true;
		}
		catch (DataIntegrityViolationException ex) {
			return false;
		}
	}

	private ParsedEvent parse(String rawMessage) {
		if (rawMessage == null || rawMessage.isBlank()) {
			throw new IllegalArgumentException("Empty notification message");
		}
		JsonNode root = objectMapper.readTree(rawMessage);
		String outboxIdStr = root.path("outboxId").stringValue(null);
		UUID outboxId = outboxIdStr != null && !outboxIdStr.isBlank() ? UUID.fromString(outboxIdStr) : null;
		String eventType = root.path("eventType").stringValue("UNKNOWN");
		JsonNode payloadNode = root.path("payload");
		Map<String, Object> payload = payloadNode.isObject()
				? objectMapper.convertValue(payloadNode, MAP_TYPE)
				: Map.of();
		return new ParsedEvent(outboxId, eventType, payload);
	}

	private record ParsedEvent(UUID outboxId, String eventType, Map<String, Object> payload) {
	}
}
