package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.booking.service.PaymentGatewayAdapter;
import com.homestay.common.auth.ExternalOtpDeliveryAdapter;
import com.homestay.common.auth.OtpDeliveryAdapter;
import com.homestay.common.storage.CloudflareR2StorageAdapter;
import com.homestay.common.storage.ObjectStorageAdapter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("prod")
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
		"POSTGRES_USER=homestay_prod_test",
		"POSTGRES_PASSWORD=prod_test_password_value",
		"JWT_SECRET=prod-cutover-jwt-signing-secret-with-64-bytes-entropy-11223344",
		"AUTH_COOKIE_SECURE=true",
		"CORS_ALLOWED_ORIGINS=https://havenandhearth.in",
		"R2_ENDPOINT=https://acct123.r2.cloudflarestorage.com",
		"R2_ACCESS_KEY_ID=r2-access-prod",
		"R2_SECRET_ACCESS_KEY=r2-secret-prod",
		"R2_PUBLIC_MEDIA_CDN_BASE_URL=https://cdn.havenandhearth.in",
		"RAZORPAY_KEY_ID=rzp_live_cutover_01",
		"RAZORPAY_KEY_SECRET=rzp_live_secret_cutover_01",
		"RAZORPAY_WEBHOOK_SECRET=whsec_live_verified_secret_01",
		"WHATSAPP_API_URL=https://graph.facebook.com/v20.0/123456/messages",
		"WHATSAPP_API_TOKEN=wa_live_bearer_token_01",
		"PROD_REQUIRE_LIVE_INTEGRATIONS=true"
})
class ProdProfileContextBootIT {

	@Autowired
	private ObjectStorageAdapter storageAdapter;

	@Autowired
	private OtpDeliveryAdapter otpDeliveryAdapter;

	@Autowired
	private PaymentGatewayAdapter paymentGatewayAdapter;

	@Autowired
	private MockMvc mockMvc;

	@Test
	void prodProfileBootsWithLiveR2OtpPaymentAdaptersProbesAndNoDevEndpoints() throws Exception {
		assertThat(storageAdapter).isInstanceOf(CloudflareR2StorageAdapter.class);
		assertThat(otpDeliveryAdapter).isInstanceOf(ExternalOtpDeliveryAdapter.class);
		assertThat(paymentGatewayAdapter.getPublicKeyId()).isEqualTo("rzp_live_cutover_01");

		mockMvc.perform(get("/actuator/health"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("UP"));

		mockMvc.perform(get("/actuator/health/readiness"))
				.andExpect(status().isOk());

		mockMvc.perform(get("/actuator/health/liveness"))
				.andExpect(status().isOk());

		// Dev-only signed storage controller must not be registered in prod
		mockMvc.perform(get("/api/v1/dev/storage/private").param("key", "k").param("expires", "9999999999").param("sig", "s"))
				.andExpect(status().isNotFound());
	}
}
