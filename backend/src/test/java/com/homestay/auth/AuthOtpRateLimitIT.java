package com.homestay.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
import com.homestay.common.auth.OtpDeliveryAdapter;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import({TestcontainersConfiguration.class, AuthOtpRateLimitIT.CapturingOtpConfig.class})
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class AuthOtpRateLimitIT {

	@TestConfiguration
	static class CapturingOtpConfig {
		@Bean
		@Primary
		CapturingOtpAdapter capturingOtpAdapter() {
			return new CapturingOtpAdapter();
		}
	}

	static class CapturingOtpAdapter implements OtpDeliveryAdapter {
		final Map<String, String> lastOtpByPhone = new ConcurrentHashMap<>();

		@Override
		public void sendOtp(String normalizedPhone, String otpCode, long ttlSeconds) {
			lastOtpByPhone.put(normalizedPhone, otpCode);
		}
	}

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private CapturingOtpAdapter capturingOtpAdapter;

	@Autowired
	private ObjectMapper objectMapper;

	@Test
	void otpRateLimitBlocksFourthRequestAndVerifyIssuesJwtWithStrictRefreshCookie() throws Exception {
		String phone = "9876543211";
		String payload = "{\"phone\":\"" + phone + "\"}";

		for (int i = 0; i < 3; i++) {
			mockMvc.perform(post("/api/v1/auth/otp/send")
							.contentType(MediaType.APPLICATION_JSON)
							.content(payload))
					.andExpect(status().isOk())
					.andExpect(jsonPath("$.ttlSeconds").value(300));
		}

		// 4th request within 10 minutes MUST return 429 Too Many Requests as RFC 7807 ProblemDetail with Retry-After
		mockMvc.perform(post("/api/v1/auth/otp/send")
						.contentType(MediaType.APPLICATION_JSON)
						.content(payload))
				.andExpect(status().isTooManyRequests())
				.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
				.andExpect(header().exists(HttpHeaders.RETRY_AFTER))
				.andExpect(jsonPath("$.status").value(429))
				.andExpect(jsonPath("$.detail").isNotEmpty())
				.andExpect(jsonPath("$.code").value("OTP_RATE_LIMIT_EXCEEDED"));

		String otp = capturingOtpAdapter.lastOtpByPhone.get("+919876543211");
		assertThat(otp).matches("^\\d{6}$");

		MvcResult verifyResult = mockMvc.perform(post("/api/v1/auth/otp/verify")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"phone\":\"" + phone + "\",\"otp\":\"" + otp + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").isNotEmpty())
				.andExpect(jsonPath("$.user.role").value("GUEST"))
				.andReturn();

		String setCookie = verifyResult.getResponse().getHeader(HttpHeaders.SET_COOKIE);
		assertThat(setCookie)
				.contains("homestay_refresh_token=")
				.contains("HttpOnly")
				.contains("Secure")
				.contains("SameSite=Strict");

		Cookie refreshCookie = verifyResult.getResponse().getCookie("homestay_refresh_token");
		assertThat(refreshCookie).isNotNull();

		// Refresh rotates token cleanly
		MvcResult refreshResult = mockMvc.perform(post("/api/v1/auth/refresh")
						.cookie(refreshCookie))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").isNotEmpty())
				.andReturn();

		JsonNode refreshedJson = objectMapper.readTree(refreshResult.getResponse().getContentAsString());
		assertThat(refreshedJson.get("user").get("phone").stringValue()).isEqualTo("+919876543211");

		// Reusing rotated old refresh cookie fails with 401
		mockMvc.perform(post("/api/v1/auth/refresh")
						.cookie(refreshCookie))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void concurrentOtpBurstEnforcesExactThreePerTenMinutesAtomicRateLimit() throws Exception {
		String burstPhone = "9876543299";
		String payload = "{\"phone\":\"" + burstPhone + "\"}";
		int threads = 10;
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(threads);
		List<Future<Integer>> results = new ArrayList<>();
		try {
			for (int i = 0; i < threads; i++) {
				Callable<Integer> task = () -> {
					ready.countDown();
					start.await();
					return mockMvc.perform(post("/api/v1/auth/otp/send")
									.contentType(MediaType.APPLICATION_JSON)
									.content(payload))
							.andReturn()
							.getResponse()
							.getStatus();
				};
				results.add(pool.submit(task));
			}
			ready.await();
			start.countDown();

			long okCount = 0;
			long throttledCount = 0;
			for (Future<Integer> future : results) {
				int code = future.get();
				if (code == 200) okCount++;
				else if (code == 429) throttledCount++;
			}
			assertThat(okCount).isEqualTo(3);
			assertThat(throttledCount).isEqualTo(7);
		}
		finally {
			pool.shutdownNow();
		}
	}
}
