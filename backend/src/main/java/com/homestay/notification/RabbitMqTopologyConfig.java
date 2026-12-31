package com.homestay.notification;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RabbitMqTopologyConfig {

	public static final String EXCHANGE_EVENTS = "homestay.events";
	public static final String QUEUE_WHATSAPP = "homestay.notifications.whatsapp";
	public static final String QUEUE_EMAIL = "homestay.notifications.email";
	public static final String QUEUE_DLQ = "homestay.notifications.dlq";

	@Bean
	public TopicExchange homestayEventsExchange() {
		return new TopicExchange(EXCHANGE_EVENTS, true, false);
	}

	@Bean
	public Queue whatsappNotificationQueue() {
		return QueueBuilder.durable(QUEUE_WHATSAPP)
				.withArgument("x-dead-letter-exchange", "")
				.withArgument("x-dead-letter-routing-key", QUEUE_DLQ)
				.build();
	}

	@Bean
	public Queue emailNotificationQueue() {
		return QueueBuilder.durable(QUEUE_EMAIL)
				.withArgument("x-dead-letter-exchange", "")
				.withArgument("x-dead-letter-routing-key", QUEUE_DLQ)
				.build();
	}

	@Bean
	public Queue notificationDlq() {
		return QueueBuilder.durable(QUEUE_DLQ).build();
	}

	@Bean
	public Binding whatsappBookingBinding(Queue whatsappNotificationQueue, TopicExchange homestayEventsExchange) {
		return BindingBuilder.bind(whatsappNotificationQueue).to(homestayEventsExchange).with("booking.#");
	}

	@Bean
	public Binding whatsappOpsBinding(Queue whatsappNotificationQueue, TopicExchange homestayEventsExchange) {
		return BindingBuilder.bind(whatsappNotificationQueue).to(homestayEventsExchange).with("ops.#");
	}

	@Bean
	public Binding emailBookingBinding(Queue emailNotificationQueue, TopicExchange homestayEventsExchange) {
		return BindingBuilder.bind(emailNotificationQueue).to(homestayEventsExchange).with("booking.#");
	}

	@Bean
	public Binding emailOpsBinding(Queue emailNotificationQueue, TopicExchange homestayEventsExchange) {
		return BindingBuilder.bind(emailNotificationQueue).to(homestayEventsExchange).with("ops.#");
	}
}
