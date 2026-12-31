package com.homestay.common.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.security.JwtTokenProvider;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.security.crypto.password.PasswordEncoder;

class AuthServiceEdgeCasesTest {

	@Test
	@SuppressWarnings("unchecked")
	void coversPhoneNormalizationAndAuthErrorBranches() {
		assertThat(AuthService.normalizePhone("9876543210")).isEqualTo("+919876543210");
		assertThat(AuthService.normalizePhone("919876543210")).isEqualTo("+919876543210");
		assertThat(AuthService.normalizePhone("+14155550123")).isEqualTo("+14155550123");
		assertThatThrownBy(() -> AuthService.normalizePhone(null)).isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> AuthService.normalizePhone("123")).isInstanceOf(BadRequestException.class);

		UserRepository userRepo = mock(UserRepository.class);
		StringRedisTemplate redis = mock(StringRedisTemplate.class);
		ValueOperations<String, String> ops = mock(ValueOperations.class);
		when(redis.opsForValue()).thenReturn(ops);
		PasswordEncoder encoder = mock(PasswordEncoder.class);

		AuthService svc = new AuthService(
				userRepo, redis, mock(OtpRateLimiter.class), mock(OtpDeliveryAdapter.class),
				mock(JwtTokenProvider.class), encoder, new OtpProperties(), new AuthProperties());

		UserEntity inactive = new UserEntity();
		inactive.setActive(false);
		inactive.setPasswordHash("hashed");
		when(userRepo.findByEmailIgnoreCase("off@t.in")).thenReturn(Optional.of(inactive));
		when(encoder.matches("x", "hashed")).thenReturn(true);
		assertThatThrownBy(() -> svc.loginWithPassword("off@t.in", "x"))
				.isInstanceOf(ForbiddenException.class);
		when(encoder.matches("wrong", "hashed")).thenReturn(false);
		assertThatThrownBy(() -> svc.loginWithPassword("off@t.in", "wrong"))
				.isInstanceOf(UnauthorizedException.class);

		UserEntity noPass = new UserEntity();
		noPass.setActive(true);
		when(userRepo.findByEmailIgnoreCase("np@t.in")).thenReturn(Optional.of(noPass));
		assertThatThrownBy(() -> svc.loginWithPassword("np@t.in", "x"))
				.isInstanceOf(UnauthorizedException.class);

		assertThatThrownBy(() -> svc.refreshSession(null)).isInstanceOf(UnauthorizedException.class);
		assertThatThrownBy(() -> svc.refreshSession("   ")).isInstanceOf(UnauthorizedException.class);
		assertThatThrownBy(() -> svc.refreshSession("missing")).isInstanceOf(UnauthorizedException.class);

		svc.logout(null);
		svc.logout("   ");
		svc.logout("tok");

		UUID missingUser = UUID.randomUUID();
		when(userRepo.findById(missingUser)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.getProfile(missingUser)).isInstanceOf(UnauthorizedException.class);
	}
}
