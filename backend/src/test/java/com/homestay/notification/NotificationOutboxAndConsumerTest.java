package com.homestay.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.OutboxProperties;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.enums.OutboxStatus;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.repository.ProcessedOutboxEventRepository;
import com.homestay.notification.service.NotificationConsumer;
import com.homestay.notification.service.NotificationDeliveryService;
import com.homestay.notification.service.OutboxPollerService;

class NotificationOutboxAndConsumerTest {

	@Test
	@SuppressWarnings("unchecked")
	void outboxPollerPublishesAndRetriesFailedEvents() {
		OutboxEventRepository repo = mock(OutboxEventRepository.class);
		RabbitTemplate rabbit = mock(RabbitTemplate.class);
		OutboxProperties props = new OutboxProperties();
		props.setBatchSize(10);
		props.setMaxRetries(2);
		TransactionTemplate tx = mock(TransactionTemplate.class);
		when(tx.execute(any(TransactionCallback.class)))
				.thenAnswer(inv -> ((TransactionCallback<?>) inv.getArgument(0)).doInTransaction(null));

		OutboxEventEntity ok = new OutboxEventEntity();
		ReflectionTestUtils.setField(ok, "id", UUID.randomUUID());
		ok.setAggregateType("BOOKING");
		ok.setAggregateId(UUID.randomUUID());
		ok.setEventType("BOOKING_CONFIRMED");
		ok.setPayload(Map.of("bookingCode", "HS-1"));
		ok.setStatus(OutboxStatus.PENDING);

		OutboxEventEntity fail = new OutboxEventEntity();
		ReflectionTestUtils.setField(fail, "id", UUID.randomUUID());
		fail.setAggregateType("BOOKING");
		fail.setAggregateId(UUID.randomUUID());
		fail.setEventType("BOOKING_CANCELLED");
		fail.setPayload(Map.of("bookingCode", "HS-2"));
		fail.setStatus(OutboxStatus.PENDING);
		fail.setRetryCount(1);

		when(repo.claimPendingBatch(10)).thenReturn(List.of(ok, fail));
		doThrow(new RuntimeException("broker down")).when(rabbit)
				.convertAndSend(eq(RabbitMqTopologyConfig.EXCHANGE_EVENTS), eq("booking.booking_cancelled"), any(String.class));

		OutboxPollerService poller = new OutboxPollerService(repo, rabbit, new ObjectMapper(), props, tx);
		assertThat(poller.publishPendingEvents()).isEqualTo(1);
		assertThat(ok.getStatus()).isEqualTo(OutboxStatus.PUBLISHED);
		assertThat(fail.getStatus()).isEqualTo(OutboxStatus.FAILED);
		assertThat(fail.getRetryCount()).isEqualTo(2);
	}

	@Test
	void notificationConsumerAndDeliveryServiceDispatchBothChannels() {
		NotificationProperties props = new NotificationProperties();
		props.setEmailFrom("test@haven.local");
		NotificationDeliveryService delivery = new NotificationDeliveryService(props);
		ProcessedOutboxEventRepository processedRepo = mock(ProcessedOutboxEventRepository.class);
		NotificationConsumer consumer = new NotificationConsumer(new ObjectMapper(), delivery, processedRepo);

		String msg = """
				{"eventType":"BOOKING_CONFIRMED","payload":{"bookingCode":"HS-99","propertyName":"Deodar Crest","checkIn":"2027-04-10","checkOut":"2027-04-12","invoiceNumber":"INV/1","totalPayable":"50000"}}
				""";
		consumer.onWhatsAppEvent(msg);
		consumer.onEmailEvent(msg);
		assertThat(delivery.getRecentDeliveries()).hasSize(2);
		delivery.clearRecentDeliveries();
		assertThat(delivery.getRecentDeliveries()).isEmpty();

		// Topology beans
		RabbitMqTopologyConfig topology = new RabbitMqTopologyConfig();
		assertThat(topology.homestayEventsExchange()).isNotNull();
		assertThat(topology.whatsappNotificationQueue()).isNotNull();
		assertThat(topology.emailNotificationQueue()).isNotNull();
		assertThat(topology.notificationDlq()).isNotNull();
		assertThat(topology.whatsappBookingBinding(topology.whatsappNotificationQueue(), topology.homestayEventsExchange())).isNotNull();
		assertThat(topology.whatsappOpsBinding(topology.whatsappNotificationQueue(), topology.homestayEventsExchange())).isNotNull();
		assertThat(topology.emailBookingBinding(topology.emailNotificationQueue(), topology.homestayEventsExchange())).isNotNull();
	}
}
