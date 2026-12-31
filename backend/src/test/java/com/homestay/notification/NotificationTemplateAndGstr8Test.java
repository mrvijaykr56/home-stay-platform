package com.homestay.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.homestay.booking.service.OwnerPortalService;
import com.homestay.common.exception.BadRequestException;
import java.time.YearMonth;
import java.util.Map;
import org.junit.jupiter.api.Test;
import com.homestay.notification.service.NotificationDeliveryService;

class NotificationTemplateAndGstr8Test {

	@Test
	void rendersHospitalityNotificationTemplatesDeterministically() {
		String wa = NotificationDeliveryService.renderTemplate(
				"WHATSAPP",
				"BOOKING_CONFIRMED",
				Map.of(
						"bookingCode", "HS-TEST9988",
						"propertyName", "Sahyadri Manor",
						"checkIn", "2028-05-10",
						"checkOut", "2028-05-12",
						"invoiceNumber", "INV/2028-29/00001",
						"totalPayable", "16200.00"));

		assertThat(wa).contains("[WHATSAPP]")
				.contains("HS-TEST9988")
				.contains("Sahyadri Manor")
				.contains("INV/2028-29/00001")
				.contains("16200.00");

		String linkMsg = NotificationDeliveryService.renderTemplate(
				"WHATSAPP",
				"WHATSAPP_PAYMENT_LINK_CREATED",
				Map.of(
						"bookingCode", "HS-WA1122",
						"propertyName", "Sahyadri Manor",
						"holdTtlMinutes", 180,
						"paymentLinkUrl", "https://rzp.io/i/stub123"));
		assertThat(linkMsg).contains("180 min").contains("https://rzp.io/i/stub123");
	}

	@Test
	void validatesYearMonthParameterAndRejectsInvalidFormat() {
		assertThat(OwnerPortalService.parseMonthOrCurrent("2028-05")).isEqualTo(YearMonth.of(2028, 5));
		assertThatThrownBy(() -> OwnerPortalService.parseMonthOrCurrent("05-2028"))
				.isInstanceOf(BadRequestException.class);
	}
}
