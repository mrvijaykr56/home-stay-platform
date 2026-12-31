package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.exception.ConflictException;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import tools.jackson.databind.ObjectMapper;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.service.PaymentGatewayAdapter;
import com.homestay.booking.service.RazorpayPaymentGatewayAdapter;
import com.homestay.booking.service.RedisLeafUnitLockService;

class BookingLocksAndGatewayTest {

	@Test
	@SuppressWarnings("unchecked")
	void redisLeafUnitLockServiceAcquiresRollsBackAndForceReleases() {
		StringRedisTemplate redis = mock(StringRedisTemplate.class);
		ValueOperations<String, String> ops = mock(ValueOperations.class);
		when(redis.opsForValue()).thenReturn(ops);

		RedisLeafUnitLockService svc = new RedisLeafUnitLockService(redis);
		UUID roomA = UUID.fromString("00000000-0000-0000-0000-000000000002");
		UUID roomB = UUID.fromString("00000000-0000-0000-0000-000000000001");
		LocalDate in = LocalDate.of(2027, 4, 10);
		LocalDate out = LocalDate.of(2027, 4, 12);

		when(ops.setIfAbsent(any(String.class), any(String.class), eq(Duration.ofMinutes(10))))
				.thenReturn(true);

		RedisLeafUnitLockService.LockHandle handle = svc.acquireLocks(
				List.of(roomA, roomB), in, out, Duration.ofMinutes(10));
		assertThat(handle.keys()).containsExactly(
				"lock:unit:" + roomB + ":2027-04-10",
				"lock:unit:" + roomB + ":2027-04-11",
				"lock:unit:" + roomA + ":2027-04-10",
				"lock:unit:" + roomA + ":2027-04-11");

		// Conflict triggers rollback of owned keys
		when(ops.setIfAbsent(eq("lock:unit:" + roomB + ":2027-04-10"), any(String.class), any(Duration.class)))
				.thenReturn(true);
		when(ops.setIfAbsent(eq("lock:unit:" + roomB + ":2027-04-11"), any(String.class), any(Duration.class)))
				.thenReturn(false);
		assertThatThrownBy(() -> svc.acquireLocks(List.of(roomA, roomB), in, out, Duration.ofMinutes(10)))
				.isInstanceOf(ConflictException.class);

		svc.forceReleaseKeys(List.of(roomB), in, out);
		verify(redis).delete(List.of(
				"lock:unit:" + roomB + ":2027-04-10",
				"lock:unit:" + roomB + ":2027-04-11"));
	}

	@Test
	void razorpayGatewayAdapterHandlesStubOrdersLinksAndRefunds() {
		RazorpayProperties props = new RazorpayProperties();
		RazorpayPaymentGatewayAdapter adapter = new RazorpayPaymentGatewayAdapter(props, new ObjectMapper());
		assertThat(adapter.getPublicKeyId()).isEqualTo("rzp_test_stub");

		BookingEntity booking = new BookingEntity();
		booking.setBookingCode("HS-UNIT1");
		booking.setTotalPayable(new BigDecimal("12345.67"));

		PaymentGatewayAdapter.OrderCreationResult order = adapter.createOrder(booking);
		assertThat(order.orderId()).startsWith("order_stub_");
		assertThat(order.amountInPaise()).isEqualTo(1234567L);
		assertThat(order.keyId()).isEqualTo("rzp_test_stub");

		assertThat(adapter.createPaymentLink(booking, 180)).isEqualTo("https://rzp.io/stub/HS-UNIT1");
		assertThat(adapter.refundPayment("pay_1", new BigDecimal("5000.00"))).startsWith("rfnd_stub_");
	}
}
