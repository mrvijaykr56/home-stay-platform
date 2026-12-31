package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.common.config.RazorpayProperties;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.service.RazorpayPaymentGatewayAdapter;

class RazorpayLiveHttpAdapterTest {

	@Test
	@SuppressWarnings("unchecked")
	void coversLiveOrderLinkRefundErrorAndWebhookEdgeCases() throws Exception {
		RazorpayProperties props = new RazorpayProperties();
		props.setKeyId("rzp_test_key");
		props.setKeySecret("rzp_test_secret");
		props.setWebhookSecret("wh_sec");

		RazorpayPaymentGatewayAdapter adapter = new RazorpayPaymentGatewayAdapter(props, new ObjectMapper());
		HttpClient http = mock(HttpClient.class);
		ReflectionTestUtils.setField(adapter, "httpClient", http);

		assertThat(adapter.getPublicKeyId()).isEqualTo("rzp_test_key");
		assertThat(adapter.verifyWebhookSignature("{}", null)).isFalse();
		assertThat(adapter.verifyWebhookSignature("{}", "")).isFalse();

		HttpResponse<String> okOrder = mock(HttpResponse.class);
		when(okOrder.statusCode()).thenReturn(200);
		when(okOrder.body()).thenReturn("{\"id\":\"order_live_1\"}");
		when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(okOrder);

		BookingEntity booking = new BookingEntity();
		booking.setBookingCode("HS-LIVE1");
		booking.setTotalPayable(new BigDecimal("1000.00"));
		assertThat(adapter.createOrder(booking).orderId()).isEqualTo("order_live_1");

		HttpResponse<String> okLink = mock(HttpResponse.class);
		when(okLink.statusCode()).thenReturn(200);
		when(okLink.body()).thenReturn("{\"short_url\":\"https://rzp.io/i/live1\"}");
		when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(okLink);
		assertThat(adapter.createPaymentLink(booking, 120)).isEqualTo("https://rzp.io/i/live1");

		HttpResponse<String> okRefund = mock(HttpResponse.class);
		when(okRefund.statusCode()).thenReturn(200);
		when(okRefund.body()).thenReturn("{\"id\":\"rfnd_live_1\"}");
		when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(okRefund);
		assertThat(adapter.refundPayment("pay_1", new BigDecimal("500.00"))).isEqualTo("rfnd_live_1");

		HttpResponse<String> errRes = mock(HttpResponse.class);
		when(errRes.statusCode()).thenReturn(500);
		when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(errRes);
		assertThatThrownBy(() -> adapter.createOrder(booking)).isInstanceOf(IllegalStateException.class);

		when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
				.thenThrow(new IOException("network down"));
		assertThatThrownBy(() -> adapter.createOrder(booking)).isInstanceOf(IllegalStateException.class);
	}
}
