package com.homestay.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.auth.AuthController;
import com.homestay.common.auth.AuthService;
import com.homestay.common.auth.OtpRateLimiter;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.CorsProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.RateLimitExceededException;
import jakarta.servlet.FilterChain;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class OwaspUnitSecurityTest {

	@Test
	void securityEventLoggerMasksPiiAndSanitizesNewlines() {
		SecurityEventLogger logger = new SecurityEventLogger();
		assertThat(SecurityEventLogger.maskPhone(null)).isEqualTo("unknown");
		assertThat(SecurityEventLogger.maskPhone("1234")).isEqualTo("***");
		assertThat(SecurityEventLogger.maskPhone("+919876543210")).isEqualTo("***3210");

		assertThat(SecurityEventLogger.maskEmail(null)).isEqualTo("unknown");
		assertThat(SecurityEventLogger.maskEmail("a@b.in")).isEqualTo("***@b.in");
		assertThat(SecurityEventLogger.maskEmail("bad")).isEqualTo("***");
		assertThat(SecurityEventLogger.maskEmail("admin@homestay.local")).isEqualTo("a***@homestay.local");

		String longDetail = "line1\r\nline2\t" + "x".repeat(250);
		logger.logEvent("TEST_EVENT\n", "/api/test", null, longDetail);
		logger.logEvent(null, null, "actor", null);
	}

	@Test
	void requestCorrelationFilterSanitizesOrGeneratesRequestIdAndClearsMdc() throws Exception {
		RequestCorrelationFilter filter = new RequestCorrelationFilter();
		FilterChain chain = (req, res) -> assertThat(MDC.get(RequestCorrelationFilter.MDC_KEY)).isNotBlank();

		MockHttpServletRequest validReq = new MockHttpServletRequest("GET", "/api/v1/properties");
		validReq.addHeader(RequestCorrelationFilter.HEADER_NAME, "trace-abc_123");
		MockHttpServletResponse validRes = new MockHttpServletResponse();
		filter.doFilter(validReq, validRes, chain);
		assertThat(validRes.getHeader(RequestCorrelationFilter.HEADER_NAME)).isEqualTo("trace-abc_123");
		assertThat(MDC.get(RequestCorrelationFilter.MDC_KEY)).isNull();

		MockHttpServletRequest forgedReq = new MockHttpServletRequest("GET", "/api/v1/properties");
		forgedReq.addHeader(RequestCorrelationFilter.HEADER_NAME, "bad\r\nid header injection");
		MockHttpServletResponse forgedRes = new MockHttpServletResponse();
		filter.doFilter(forgedReq, forgedRes, chain);
		assertThat(forgedRes.getHeader(RequestCorrelationFilter.HEADER_NAME)).hasSize(36);
		assertThat(MDC.get(RequestCorrelationFilter.MDC_KEY)).isNull();
	}

	@Test
	void outboundUrlValidatorBlocksSsrfMetadataPrivateIpsAndPlaintextHttp() {
		assertThat(OutboundUrlValidator.validateExternalUrl("https://api.razorpay.com/v1", false, "rp").getHost())
				.isEqualTo("api.razorpay.com");
		assertThat(OutboundUrlValidator.validateExternalUrl("http://127.0.0.1:8089/messages", true, "wa").getPort())
				.isEqualTo(8089);
		assertThat(OutboundUrlValidator.validateExternalUrl("https://localhost:8443/hook", true, "wa").getHost())
				.isEqualTo("localhost");

		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("  ", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("http://[bad url", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("https://user:pass@example.com/a", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("https://169.254.169.254/latest", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("http://127.0.0.1:8080/a", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("ftp://example.com/a", true, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("http://api.example.com/a", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("https://10.0.0.5/a", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> OutboundUrlValidator.validateExternalUrl("https://[not:valid:ip]/a", false, "u"))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void prodSecurityValidatorEnforcesSecureCookiesRealSecretsAndHttpsUrls() {
		AuthProperties auth = new AuthProperties();
		auth.setJwtSecret("0123456789abcdef0123456789abcdef0123456789abcdef");
		auth.setCookieSecure(true);

		RazorpayProperties rp = new RazorpayProperties();
		rp.setAllowStub(false);
		rp.setBaseUrl("https://api.razorpay.com/v1");

		NotificationProperties np = new NotificationProperties();
		np.setWhatsappApiUrl("https://graph.facebook.com/v20.0/123/messages");

		StorageProperties sp = new StorageProperties();
		sp.setR2Endpoint("https://acct.r2.cloudflarestorage.com");

		new ProdSecurityValidator(auth, rp, np, sp).validateProdPosture();

		AuthProperties insecureCookie = new AuthProperties();
		insecureCookie.setJwtSecret(auth.getJwtSecret());
		insecureCookie.setCookieSecure(false);
		assertThatThrownBy(() -> new ProdSecurityValidator(insecureCookie, rp, np, sp).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		AuthProperties devSecret = new AuthProperties();
		devSecret.setJwtSecret("local-dev-jwt-secret-must-be-at-least-32-chars");
		devSecret.setCookieSecure(true);
		assertThatThrownBy(() -> new ProdSecurityValidator(devSecret, rp, np, sp).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		RazorpayProperties stubRp = new RazorpayProperties();
		stubRp.setAllowStub(true);
		assertThatThrownBy(() -> new ProdSecurityValidator(auth, stubRp, np, sp).validateProdPosture())
				.isInstanceOf(IllegalStateException.class);

		// Optional blank URLs pass cleanly in prod when unconfigured
		RazorpayProperties blankRp = new RazorpayProperties();
		blankRp.setAllowStub(false);
		blankRp.setBaseUrl("");
		NotificationProperties blankNp = new NotificationProperties();
		StorageProperties blankSp = new StorageProperties();
		new ProdSecurityValidator(auth, blankRp, blankNp, blankSp).validateProdPosture();
	}

	@Test
	@SuppressWarnings("unchecked")
	void otpRateLimiterEnforcesIpSendAndVerifyQuotas() {
		StringRedisTemplate redis = mock(StringRedisTemplate.class);
		OtpProperties props = new OtpProperties();
		props.setRateLimitMaxRequests(3);
		props.setIpRateLimitMaxRequests(2);
		props.setIpVerifyMaxRequests(2);
		OtpRateLimiter limiter = new OtpRateLimiter(redis, props, new SecurityEventLogger());

		when(redis.execute(any(RedisScript.class), anyList(), any()))
				.thenReturn(1L, 3L);
		when(redis.getExpire(any(), any())).thenReturn(60L);
		assertThatThrownBy(() -> limiter.checkSendQuota("+919800000001", "203.0.113.10"))
				.isInstanceOf(RateLimitExceededException.class);

		when(redis.execute(any(RedisScript.class), anyList(), any())).thenReturn(3L);
		assertThatThrownBy(() -> limiter.checkVerifyIpQuota("203.0.113.10"))
				.isInstanceOf(RateLimitExceededException.class);
		limiter.checkVerifyIpQuota("   ");
	}

	@Test
	void authControllerValidatesRefererOriginWhenOriginHeaderAbsent() {
		AuthService authService = mock(AuthService.class);
		AuthProperties authProps = new AuthProperties();
		authProps.setCookieSecure(false);
		CorsProperties corsProps = new CorsProperties();
		corsProps.setAllowedOrigins(List.of("http://localhost:4200"));
		AuthController controller = new AuthController(authService, authProps, corsProps, new SecurityEventLogger());

		MockHttpServletRequest badRefererReq = new MockHttpServletRequest("POST", "/api/v1/auth/logout");
		badRefererReq.setScheme("http");
		badRefererReq.setServerName("localhost");
		badRefererReq.setServerPort(8080);
		badRefererReq.addHeader(HttpHeaders.REFERER, "https://attacker.example/csrf.html");

		assertThatThrownBy(() -> controller.logout(null, badRefererReq))
				.isInstanceOf(ForbiddenException.class);
	}

	@Test
	void jwtTokenProviderRejectsJweZipAlgConfusionAndOversizedTokens_ISS074() throws Exception {
		AuthProperties props = new AuthProperties();
		props.setJwtSecret("0123456789abcdef0123456789abcdef0123456789abcdef");
		props.setAccessTtlMinutes(15);
		JwtTokenProvider provider = new JwtTokenProvider(props);

		UserEntity user = new UserEntity();
		user.setId(UUID.randomUUID());
		user.setRole(UserRole.GUEST);
		user.setPhone("+919876543210");
		String validToken = provider.generateAccessToken(user);
		AuthenticatedUser parsed = provider.parseAccessToken(validToken);
		assertThat(parsed.userId()).isEqualTo(user.getId());
		assertThat(parsed.role()).isEqualTo(UserRole.GUEST);
		assertThat(parsed.phone()).isEqualTo("+919876543210");
		assertThat(parsed.email()).isNull();

		// 1. Oversized token must be rejected
		String oversized = "eyJhbGciOiJIUzI1NiJ9." + "a".repeat(9000) + ".sig";
		assertThatThrownBy(() -> provider.parseAccessToken(oversized))
				.isInstanceOf(RuntimeException.class);

		// 2. Five-segment JWE token must be rejected
		assertThatThrownBy(() -> provider.parseAccessToken("eyJhbGciOiJkaXIiLCJlbmMiOiJBMTI4R0NNIn0..aaaa.bbbb.cccc"))
				.isInstanceOf(RuntimeException.class);

		// 3. Compressed JWS (`zip` header) must be rejected even when signed with valid key (CVE-2026-142242 guard)
		String zipHeader = Base64.getUrlEncoder().withoutPadding()
				.encodeToString("{\"alg\":\"HS256\",\"zip\":\"DEF\"}".getBytes(StandardCharsets.UTF_8));
		String payload = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(("{\"iss\":\"homestay-platform\",\"jti\":\"j1\",\"sub\":\"" + user.getId()
						+ "\",\"role\":\"GUEST\",\"type\":\"access\",\"exp\":"
						+ (Instant.now().getEpochSecond() + 300) + "}").getBytes(StandardCharsets.UTF_8));
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(props.getJwtSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		String sig = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(mac.doFinal((zipHeader + "." + payload).getBytes(StandardCharsets.UTF_8)));
		assertThatThrownBy(() -> provider.parseAccessToken(zipHeader + "." + payload + "." + sig))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("Unsupported");

		// 4. Unsigned / alg=none confusion must be rejected
		String noneHeader = Base64.getUrlEncoder().withoutPadding()
				.encodeToString("{\"alg\":\"none\"}".getBytes(StandardCharsets.UTF_8));
		assertThatThrownBy(() -> provider.parseAccessToken(noneHeader + "." + payload + "."))
				.isInstanceOf(RuntimeException.class);
	}
}
