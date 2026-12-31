package com.homestay.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;
import com.homestay.notification.service.NotificationDeliveryService;

class NotificationTemplatesEdgeCasesTest {

	@Test
	void rendersAllEventTemplatesCleanly() {
		Map<String, Object> payload = Map.ofEntries(
				Map.entry("bookingCode", "HS-100"),
				Map.entry("propertyName", "Deodar Crest"),
				Map.entry("checkIn", "2027-04-10"),
				Map.entry("checkOut", "2027-04-12"),
				Map.entry("invoiceNumber", "INV/1"),
				Map.entry("totalPayable", "50000"),
				Map.entry("holdTtlMinutes", 180),
				Map.entry("paymentLinkUrl", "https://rzp.io/i/1"),
				Map.entry("cancellationTier", "FULL_GT_14D"),
				Map.entry("refundAmount", "50000"),
				Map.entry("damageReported", true));

		assertThat(NotificationDeliveryService.renderTemplate("WHATSAPP", "BOOKING_CONFIRMED", payload))
				.contains("confirmed");
		assertThat(NotificationDeliveryService.renderTemplate("WHATSAPP", "WHATSAPP_PAYMENT_LINK_CREATED", payload))
				.contains("Reservation hold");
		assertThat(NotificationDeliveryService.renderTemplate("EMAIL", "BOOKING_CANCELLED", payload))
				.contains("cancelled");
		assertThat(NotificationDeliveryService.renderTemplate("WHATSAPP", "CHECKIN_COMPLETED", payload))
				.contains("checked in");
		assertThat(NotificationDeliveryService.renderTemplate("EMAIL", "CHECKOUT_COMPLETED", payload))
				.contains("damageReported=true");
		assertThat(NotificationDeliveryService.renderTemplate("EMAIL", "CUSTOM_EVENT", payload))
				.contains("Event CUSTOM_EVENT");
	}
}
