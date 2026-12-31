package com.homestay.common.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.security.JwtTokenProvider;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

class AuthServiceTest {

	private UserRepository userRepository;
	private StringRedisTemplate redisTemplate;
	private ValueOperations<String, String> valueOps;
	private OtpRateLimiter otpRateLimiter;
	private OtpDeliveryAdapter otpDeliveryAdapter;
	private JwtTokenProvider jwtTokenProvider;
	private PasswordEncoder passwordEncoder;
	private AuthService authService;

	@BeforeEach
	@SuppressWarnings("unchecked")
	void setUp() {
		userRepository = mock(UserRepository.class);
		redisTemplate = mock(StringRedisTemplate.class);
		valueOps = mock(ValueOperations.class);
		when(redisTemplate.opsForValue()).thenReturn(valueOps);
		otpRateLimiter = mock(OtpRateLimiter.class);
		otpDeliveryAdapter = mock(OtpDeliveryAdapter.class);

		AuthProperties authProps = new AuthProperties();
		authProps.setJwtSecret("unit-test-secret-key-at-least-32-bytes-long-0123456");
		authProps.setAccessTtlMinutes(15);
		authProps.setRefreshTtlDays(7);
		jwtTokenProvider = new JwtTokenProvider(authProps);

		OtpProperties otpProps = new OtpProperties();
		otpProps.setTtlSeconds(300);
		otpProps.setMaxVerifyAttempts(5);

		passwordEncoder = new BCryptPasswordEncoder();
		authService = new AuthService(
				userRepository, redisTemplate, otpRateLimiter, otpDeliveryAdapter,
				jwtTokenProvider, passwordEncoder, otpProps, authProps);
	}

	@Test
	void normalizePhoneConvertsIndianTenDigitToE164() {
		assertThat(AuthService.normalizePhone("9876543210")).isEqualTo("+919876543210");
		assertThat(AuthService.normalizePhone("+91 98765-43210")).isEqualTo("+919876543210");
		assertThatThrownBy(() -> AuthService.normalizePhone("123"))
				.isInstanceOf(BadRequestException.class);
	}

	@Test
	void sendAndVerifyOtpProvisionsGuestAndIssuesJwt() {
		var sendRes = authService.sendOtp("9876543210");
		assertThat(sendRes.ttlSeconds()).isEqualTo(300L);

		ArgumentCaptor<String> otpCaptor = ArgumentCaptor.forClass(String.class);
		verify(otpDeliveryAdapter).sendOtp(eq("+919876543210"), otpCaptor.capture(), eq(300L));
		String issuedOtp = otpCaptor.getValue();
		assertThat(issuedOtp).matches("^\\d{6}$");

		when(redisTemplate.execute(any(), org.mockito.ArgumentMatchers.anyList(), any(), any(), eq(AuthService.sha256Hex(issuedOtp))))
				.thenReturn(1L);
		when(userRepository.findByPhone("+919876543210")).thenReturn(Optional.empty());
		when(userRepository.save(any(UserEntity.class))).thenAnswer(inv -> {
			UserEntity saved = inv.getArgument(0);
			saved.setId(UUID.randomUUID());
			return saved;
		});

		AuthService.AuthTokens tokens = authService.verifyOtp("9876543210", issuedOtp);
		assertThat(tokens.response().user().role()).isEqualTo(UserRole.GUEST);
		assertThat(tokens.response().user().phone()).isEqualTo("+919876543210");
		assertThat(jwtTokenProvider.parseAccessToken(tokens.response().accessToken()).role())
				.isEqualTo(UserRole.GUEST);
		verify(valueOps).set(eq("otp:code:+919876543210"), eq(AuthService.sha256Hex(issuedOtp)), eq(Duration.ofSeconds(300)));
		verify(valueOps).set(startsWith("auth:refresh:"), anyString(), eq(Duration.ofDays(7)));
	}

	@Test
	void verifyOtpLocksAfterMaxAttemptsAndBlocksInactiveUser() {
		when(redisTemplate.execute(any(), org.mockito.ArgumentMatchers.anyList(), any(), any(), anyString()))
				.thenReturn(-1L);

		assertThatThrownBy(() -> authService.verifyOtp("+919876543210", "000000"))
				.isInstanceOf(UnauthorizedException.class);

		UserEntity disabled = new UserEntity();
		disabled.setId(UUID.randomUUID());
		disabled.setEmail("owner@test.com");
		disabled.setPasswordHash(passwordEncoder.encode("secret"));
		disabled.setRole(UserRole.OWNER);
		disabled.setActive(false);
		when(userRepository.findByEmailIgnoreCase("owner@test.com")).thenReturn(Optional.of(disabled));

		assertThatThrownBy(() -> authService.loginWithPassword("owner@test.com", "secret"))
				.isInstanceOf(ForbiddenException.class);
	}
}
