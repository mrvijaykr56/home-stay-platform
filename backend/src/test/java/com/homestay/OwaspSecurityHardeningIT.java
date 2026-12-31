package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.security.JwtTokenProvider;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class OwaspSecurityHardeningIT {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private PasswordEncoder passwordEncoder;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private AuthProperties authProperties;

	@Autowired
	private StringRedisTemplate redisTemplate;

	private UUID createdUserId;
	private final java.util.List<String> redisKeys = new java.util.ArrayList<>();

	@AfterEach
	void cleanup() {
		if (createdUserId != null) {
			userRepository.deleteById(createdUserId);
			createdUserId = null;
		}
		if (!redisKeys.isEmpty()) {
			redisTemplate.delete(redisKeys);
			redisKeys.clear();
		}
	}

	@Test
	void apiResponsesEmitOwaspSecurityHeadersAndCorrelationId_ISS067() throws Exception {
		MvcResult res = mockMvc.perform(get("/api/v1/properties")
						.header("X-Request-Id", "owasp-req-123"))
				.andExpect(status().isOk())
				.andExpect(header().string("X-Content-Type-Options", "nosniff"))
				.andExpect(header().string("X-Frame-Options", "DENY"))
				.andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
				.andExpect(header().string("Permissions-Policy", org.hamcrest.Matchers.containsString("camera=()")))
				.andExpect(header().string("Content-Security-Policy", org.hamcrest.Matchers.containsString("frame-ancestors 'none'")))
				.andExpect(header().string("Cross-Origin-Resource-Policy", "same-origin"))
				.andExpect(header().string("X-Request-Id", "owasp-req-123"))
				.andReturn();

		assertThat(res.getResponse().getHeader("Content-Security-Policy")).contains("default-src 'none'");
	}

	@Test
	void pageableSizeIsCappedAt100AgainstOversizedQueryDos_ISS072() throws Exception {
		mockMvc.perform(get("/api/v1/properties").param("size", "2000"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.size").value(100));
	}

	@Test
	void cookieRefreshLogoutEnforceOriginAndJwtVerifiesIssuerAndJti_ISS070() throws Exception {
		UserEntity owner = new UserEntity();
		owner.setFullName("OWASP Owner");
		owner.setPhone("+919877766655");
		owner.setEmail("owasp-owner-" + UUID.randomUUID().toString().substring(0, 6) + "@example.com");
		owner.setRole(UserRole.OWNER);
		owner.setActive(true);
		owner.setPasswordHash(passwordEncoder.encode("StrongPass!123"));
		owner = userRepository.saveAndFlush(owner);
		createdUserId = owner.getId();

		// JWT includes iss and jti claims, and tampered issuer is rejected
		String token = jwtTokenProvider.generateAccessToken(owner);
		String[] parts = token.split("\\.");
		assertThat(parts).hasSize(3);
		ObjectMapper mapper = new ObjectMapper();
		Map<String, Object> claims = mapper.readValue(
				Base64.getUrlDecoder().decode(parts[1]), new TypeReference<>() {});
		assertThat(claims.get("iss")).isEqualTo("homestay-platform");
		assertThat(String.valueOf(claims.get("jti"))).isNotBlank();

		String foreignHeader = Base64.getUrlEncoder().withoutPadding()
				.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
		String foreignPayload = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(("{\"sub\":\"" + owner.getId()
						+ "\",\"iss\":\"untrusted-foreign-issuer\",\"jti\":\"" + UUID.randomUUID()
						+ "\",\"role\":\"OWNER\",\"type\":\"access\",\"iat\":" + Instant.now().getEpochSecond()
						+ ",\"exp\":" + (Instant.now().getEpochSecond() + 600) + "}")
						.getBytes(StandardCharsets.UTF_8));
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(authProperties.getJwtSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		String foreignSig = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(mac.doFinal((foreignHeader + "." + foreignPayload).getBytes(StandardCharsets.UTF_8)));
		String foreignIssuerJwt = foreignHeader + "." + foreignPayload + "." + foreignSig;
		mockMvc.perform(get("/api/v1/owner/dashboard")
						.header(HttpHeaders.AUTHORIZATION, "Bearer " + foreignIssuerJwt))
				.andExpect(status().isUnauthorized());

		// Login cleanly and acquire refresh cookie
		MvcResult loginRes = mockMvc.perform(post("/api/v1/auth/login")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"%s\",\"password\":\"StrongPass!123\"}".formatted(owner.getEmail())))
				.andExpect(status().isOk())
				.andReturn();
		Cookie refreshCookie = loginRes.getResponse().getCookie("homestay_refresh_token");
		assertThat(refreshCookie).isNotNull();

		// Cross-site Origin on cookie-authenticated /refresh & /logout must be blocked (403)
		mockMvc.perform(post("/api/v1/auth/refresh")
						.cookie(refreshCookie)
						.header(HttpHeaders.ORIGIN, "https://evil.example"))
				.andExpect(status().isForbidden());

		mockMvc.perform(post("/api/v1/auth/logout")
						.cookie(refreshCookie)
						.header(HttpHeaders.ORIGIN, "https://evil.example"))
				.andExpect(status().isForbidden());

		// Allowed origin succeeds
		MvcResult okRefresh = mockMvc.perform(post("/api/v1/auth/refresh")
						.cookie(refreshCookie)
						.header(HttpHeaders.ORIGIN, "http://localhost:4200"))
				.andExpect(status().isOk())
				.andReturn();
		Cookie rotated = okRefresh.getResponse().getCookie("homestay_refresh_token");
		assertThat(rotated).isNotNull();

		mockMvc.perform(post("/api/v1/auth/logout")
						.cookie(rotated)
						.header(HttpHeaders.ORIGIN, "http://localhost:4200"))
				.andExpect(status().isNoContent());
	}
}
