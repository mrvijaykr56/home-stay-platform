package com.homestay.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BookingProperties;
import com.homestay.common.config.BootstrapAdminProperties;
import com.homestay.common.config.NotificationProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.config.OutboxProperties;
import com.homestay.common.config.PlatformProperties;
import com.homestay.common.config.RazorpayProperties;
import com.homestay.common.config.StorageProperties;
import jakarta.servlet.FilterChain;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.ObjectMapper;

class CommonSecurityAndAuditTest {

	@AfterEach
	void clearSecurityContext() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void adminAuditLoggerRecordsMutationWithoutErrors() {
		new AdminAuditLogger().logMutation(UUID.randomUUID(), "CREATE", "PROPERTY", UUID.randomUUID());
	}

	@Test
	void securityExceptionHandlerWritesUnauthorizedAndForbiddenJson() throws Exception {
		SecurityExceptionHandler handler = new SecurityExceptionHandler(new ObjectMapper());
		MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/admin/properties");

		MockHttpServletResponse unauthRes = new MockHttpServletResponse();
		handler.commence(req, unauthRes, new BadCredentialsException("missing"));
		assertThat(unauthRes.getStatus()).isEqualTo(401);
		assertThat(unauthRes.getContentType()).startsWith("application/problem+json");
		assertThat(unauthRes.getContentAsString())
				.contains("UNAUTHORIZED")
				.contains("\"status\":401")
				.contains("\"detail\"")
				.contains("\"title\"")
				.contains("\"type\"");

		MockHttpServletResponse forbidRes = new MockHttpServletResponse();
		handler.handle(req, forbidRes, new AccessDeniedException("denied"));
		assertThat(forbidRes.getStatus()).isEqualTo(403);
		assertThat(forbidRes.getContentType()).startsWith("application/problem+json");
		assertThat(forbidRes.getContentAsString())
				.contains("ACCESS_DENIED")
				.contains("\"status\":403");

		com.homestay.common.config.CorsProperties corsProps = new com.homestay.common.config.CorsProperties();
		corsProps.setAllowedOrigins(java.util.List.of("http://localhost:4200"));
		SecurityConfig secCfg = new SecurityConfig(
				mock(JwtAuthenticationFilter.class), handler, corsProps);
		var corsConfig = secCfg.corsConfigurationSource().getCorsConfiguration(req);
		assertThat(corsConfig).isNotNull();
		assertThat(corsConfig.getAllowedOrigins()).containsExactly("http://localhost:4200");
		assertThat(corsConfig.getAllowCredentials()).isTrue();
		assertThat(corsConfig.getExposedHeaders())
				.contains("Content-Disposition", "Retry-After", "X-Request-Id");
	}

	@Test
	void jwtAuthenticationFilterHandlesValidInvalidAndMissingTokens() throws Exception {
		JwtTokenProvider provider = mock(JwtTokenProvider.class);
		JwtAuthenticationFilter filter = new JwtAuthenticationFilter(provider);
		FilterChain chain = mock(FilterChain.class);

		// Missing header
		MockHttpServletRequest noHeader = new MockHttpServletRequest("GET", "/api/v1/properties");
		filter.doFilter(noHeader, new MockHttpServletResponse(), chain);
		assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

		// Valid bearer token
		AuthenticatedUser user = new AuthenticatedUser(UUID.randomUUID(), UserRole.ADMIN, "+919999999999", "a@b.in");
		when(provider.parseAccessToken("valid-jwt")).thenReturn(user);
		MockHttpServletRequest validReq = new MockHttpServletRequest("GET", "/api/v1/admin/properties");
		validReq.addHeader("Authorization", "Bearer valid-jwt");
		filter.doFilter(validReq, new MockHttpServletResponse(), chain);
		assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
		assertThat(SecurityContextHolder.getContext().getAuthentication().getPrincipal()).isEqualTo(user);

		// Invalid token clears context
		SecurityContextHolder.clearContext();
		when(provider.parseAccessToken("bad-jwt")).thenThrow(new RuntimeException("invalid"));
		MockHttpServletRequest badReq = new MockHttpServletRequest("GET", "/api/v1/admin/properties");
		badReq.addHeader("Authorization", "Bearer bad-jwt");
		filter.doFilter(badReq, new MockHttpServletResponse(), chain);
		assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
		verify(provider).parseAccessToken("bad-jwt");
	}

	@Test
	void configPropertiesGettersAndSettersRoundTrip() {
		AuthProperties auth = new AuthProperties();
		auth.setJwtSecret("0123456789abcdef0123456789abcdef");
		auth.setAccessTtlMinutes(15);
		auth.setRefreshTtlDays(30);
		auth.setCookieSecure(true);
		assertThat(auth.isCookieSecure()).isTrue();
		assertThat(auth.getAccessTtlMinutes()).isEqualTo(15);
		assertThat(auth.getRefreshTtlDays()).isEqualTo(30);

		BookingProperties booking = new BookingProperties();
		booking.setDirectHoldTtlMinutes(10);
		booking.setMinWhatsappHoldTtlMinutes(60);
		booking.setMaxWhatsappHoldTtlMinutes(360);
		booking.setExpirySweepMs(120000);
		assertThat(booking.getDirectHoldTtlMinutes()).isEqualTo(10);
		assertThat(booking.getMinWhatsappHoldTtlMinutes()).isEqualTo(60);
		assertThat(booking.getMaxWhatsappHoldTtlMinutes()).isEqualTo(360);
		assertThat(booking.getExpirySweepMs()).isEqualTo(120000);

		BootstrapAdminProperties bootstrap = new BootstrapAdminProperties();
		bootstrap.setEmail("a@b.in");
		bootstrap.setPhone("+919999999999");
		bootstrap.setPassword("secret");
		assertThat(bootstrap.getEmail()).isEqualTo("a@b.in");
		assertThat(bootstrap.getPhone()).isEqualTo("+919999999999");
		assertThat(bootstrap.getPassword()).isEqualTo("secret");

		NotificationProperties notif = new NotificationProperties();
		notif.setWhatsappApiUrl("https://wa");
		notif.setWhatsappApiToken("tok");
		notif.setEmailFrom("a@b.in");
		assertThat(notif.getWhatsappApiUrl()).isEqualTo("https://wa");
		assertThat(notif.getWhatsappApiToken()).isEqualTo("tok");
		assertThat(notif.getEmailFrom()).isEqualTo("a@b.in");

		OtpProperties otp = new OtpProperties();
		otp.setTtlSeconds(300);
		otp.setRateLimitMaxRequests(3);
		otp.setRateLimitWindowMinutes(10);
		otp.setMaxVerifyAttempts(5);
		assertThat(otp.getMaxVerifyAttempts()).isEqualTo(5);

		OutboxProperties outbox = new OutboxProperties();
		outbox.setPollMs(5000);
		outbox.setBatchSize(20);
		outbox.setMaxRetries(5);
		assertThat(outbox.getBatchSize()).isEqualTo(20);

		PlatformProperties platform = new PlatformProperties();
		platform.setLegalName("Haven");
		platform.setGstin("27AABCH1234F1Z2");
		platform.setState("Maharashtra");
		assertThat(platform.getState()).isEqualTo("Maharashtra");

		RazorpayProperties rzp = new RazorpayProperties();
		rzp.setKeyId("rzp_test");
		rzp.setKeySecret("sec");
		rzp.setWebhookSecret("wh");
		assertThat(rzp.getKeyId()).isEqualTo("rzp_test");
		assertThat(rzp.getKeySecret()).isEqualTo("sec");
		assertThat(rzp.getWebhookSecret()).isEqualTo("wh");

		StorageProperties storage = new StorageProperties();
		storage.setR2Endpoint("https://r2");
		storage.setR2Region("auto");
		storage.setR2AccessKeyId("ak");
		storage.setR2SecretAccessKey("sk");
		storage.setPublicMediaBucket("pub");
		storage.setPublicMediaCdnBaseUrl("http://cdn");
		storage.setPrivateKycBucket("priv");
		storage.setLocalRootDir(".local");
		assertThat(storage.isR2Configured()).isTrue();
		assertThat(storage.getPublicMediaCdnBaseUrl()).isEqualTo("http://cdn");
	}
}
