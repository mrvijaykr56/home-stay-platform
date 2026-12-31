package com.homestay.common.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.common.auth.AuthController;
import com.homestay.common.auth.AuthService;
import com.homestay.common.auth.BootstrapAdminRunner;
import com.homestay.common.auth.LoggingOtpDeliveryAdapter;
import com.homestay.common.auth.OtpRateLimiter;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.auth.dto.AuthResponse;
import com.homestay.common.auth.dto.OtpSendRequest;
import com.homestay.common.auth.dto.OtpSendResponse;
import com.homestay.common.auth.dto.OtpVerifyRequest;
import com.homestay.common.auth.dto.PasswordLoginRequest;
import com.homestay.common.auth.dto.UserSummaryDto;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.BootstrapAdminProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.RateLimitExceededException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;

class CommonStorageAndAuthTest {

	@TempDir
	Path tempDir;

	@Test
	void localStubStorageAdapterAndMediaControllerWorkEndToEnd() {
		StorageProperties props = new StorageProperties();
		props.setLocalRootDir(tempDir.toString());
		props.setPublicMediaCdnBaseUrl("http://localhost:8080/media/");
		LocalStubStorageAdapter adapter = new LocalStubStorageAdapter(props);

		byte[] bytes = new byte[]{1, 2, 3, 4};
		StorageResult res = adapter.uploadPublicMedia("properties/p1/a.png", bytes, "image/png");
		assertThat(res.key()).isEqualTo("properties/p1/a.png");
		assertThat(res.cdnUrl()).isEqualTo("http://localhost:8080/media/properties/p1/a.png");
		assertThat(adapter.readLocalPublicMedia("properties/p1/a.png")).isEqualTo(bytes);

		String kycKey = adapter.uploadPrivateKyc("kyc/b1/id.jpg", bytes, "image/jpeg");
		assertThat(adapter.readPrivateObject(kycKey)).isEqualTo(bytes);
		assertThat(adapter.generatePrivateKycPresignedUrl(kycKey, Duration.ofMinutes(5)))
				.startsWith("local-private://kyc/b1/id.jpg?expiresIn=300");

		assertThatThrownBy(() -> adapter.readLocalPublicMedia("missing.png"))
				.isInstanceOf(ResourceNotFoundException.class);
		assertThatThrownBy(() -> adapter.readPrivateObject("missing.jpg"))
				.isInstanceOf(ResourceNotFoundException.class);
		assertThatThrownBy(() -> adapter.uploadPublicMedia("../escape.png", bytes, "image/png"))
				.isInstanceOf(BadRequestException.class);

		LocalMediaController controller = new LocalMediaController(adapter);
		MockHttpServletRequest pngReq = new MockHttpServletRequest("GET", "/media/properties/p1/a.png");
		ResponseEntity<byte[]> pngRes = controller.getPublicMedia(pngReq);
		assertThat(pngRes.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(pngRes.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);

		adapter.uploadPublicMedia("properties/p1/a.webp", bytes, "image/webp");
		assertThat(controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/properties/p1/a.webp"))
				.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("image/webp"));
		adapter.uploadPublicMedia("properties/p1/a.avif", bytes, "image/avif");
		assertThat(controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/properties/p1/a.avif"))
				.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("image/avif"));
		adapter.uploadPublicMedia("properties/p1/a.jpg", bytes, "image/jpeg");
		assertThat(controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/properties/p1/a.jpg"))
				.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_JPEG);
		adapter.uploadPublicMedia("properties/p1/tour.mp4", bytes, "video/mp4");
		MockHttpServletRequest mp4Full = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
		ResponseEntity<byte[]> mp4FullRes = controller.getPublicMedia(mp4Full);
		assertThat(mp4FullRes.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(mp4FullRes.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("video/mp4"));
		assertThat(mp4FullRes.getHeaders().getFirst("Accept-Ranges")).isEqualTo("bytes");

		adapter.uploadPublicMedia("properties/p1/tour.webm", bytes, "video/webm");
		assertThat(controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/properties/p1/tour.webm"))
				.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("video/webm"));

		MockHttpServletRequest rangeStartEnd = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
		rangeStartEnd.addHeader("Range", "bytes=0-1");
		ResponseEntity<byte[]> r1 = controller.getPublicMedia(rangeStartEnd);
		assertThat(r1.getStatusCode()).isEqualTo(HttpStatus.PARTIAL_CONTENT);
		assertThat(r1.getBody()).containsExactly(1, 2);
		assertThat(r1.getHeaders().getFirst("Content-Range")).isEqualTo("bytes 0-1/4");

		MockHttpServletRequest rangeOpen = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
		rangeOpen.addHeader("Range", "bytes=2-");
		assertThat(controller.getPublicMedia(rangeOpen).getBody()).containsExactly(3, 4);

		MockHttpServletRequest rangeSuffix = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
		rangeSuffix.addHeader("Range", "bytes=-2");
		assertThat(controller.getPublicMedia(rangeSuffix).getBody()).containsExactly(3, 4);

		MockHttpServletRequest rangeMulti = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
		rangeMulti.addHeader("Range", "bytes=1-2, 3-3");
		assertThat(controller.getPublicMedia(rangeMulti).getBody()).containsExactly(2, 3);

		for (String badRange : List.of("bytes=10-20", "bytes=2-1", "bytes=-0", "bytes=abc", "bytes=nodash")) {
			MockHttpServletRequest badReq = new MockHttpServletRequest("GET", "/media/properties/p1/tour.mp4");
			badReq.addHeader("Range", badRange);
			assertThat(controller.getPublicMedia(badReq).getStatusCode()).isEqualTo(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
		}

		assertThatThrownBy(() -> controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/../secret.png")))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> controller.getPublicMedia(new MockHttpServletRequest("GET", "/media/%2e%2e/secret.png")))
				.isInstanceOf(BadRequestException.class);

		adapter.deletePublicMedia("properties/p1/a.png");
		assertThatThrownBy(() -> adapter.readLocalPublicMedia("properties/p1/a.png"))
				.isInstanceOf(ResourceNotFoundException.class);
	}

	@Test
	@SuppressWarnings("unchecked")
	void authControllerOtpRateLimiterLoggingAdapterAndBootstrapRunnerWork() throws Exception {
		AuthService authService = mock(AuthService.class);
		AuthProperties authProps = new AuthProperties();
		authProps.setRefreshTtlDays(30);
		authProps.setCookieSecure(false);
		AuthController controller = new AuthController(authService, authProps);

		UUID userId = UUID.randomUUID();
		UserSummaryDto summary = new UserSummaryDto(userId, "Admin", "a@b.in", "+919999999999", UserRole.ADMIN);
		AuthService.AuthTokens tokens = new AuthService.AuthTokens(new AuthResponse("jwt", summary), "refresh-tok");

		when(authService.sendOtp("+919876543210")).thenReturn(new OtpSendResponse(300));
		assertThat(controller.sendOtp(new OtpSendRequest("+919876543210")).getBody().ttlSeconds()).isEqualTo(300);

		when(authService.verifyOtp("+919876543210", "123456")).thenReturn(tokens);
		assertThat(controller.verifyOtp(new OtpVerifyRequest("+919876543210", "123456"))
				.getBody().accessToken()).isEqualTo("jwt");

		when(authService.loginWithPassword("a@b.in", "pass")).thenReturn(tokens);
		assertThat(controller.login(new PasswordLoginRequest("a@b.in", "pass"))
				.getBody().accessToken()).isEqualTo("jwt");

		when(authService.refreshSession("refresh-tok")).thenReturn(tokens);
		assertThat(controller.refresh("refresh-tok").getBody().accessToken()).isEqualTo("jwt");

		assertThat(controller.logout("refresh-tok").getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

		when(authService.getProfile(userId)).thenReturn(summary);
		AuthenticatedUser principal = new AuthenticatedUser(userId, UserRole.ADMIN, "+919999999999", "a@b.in");
		assertThat(controller.me(principal).getBody().email()).isEqualTo("a@b.in");

		// Logging adapter
		new LoggingOtpDeliveryAdapter().sendOtp("+919876543210", "123456", 300);

		// OtpRateLimiter
		StringRedisTemplate redis = mock(StringRedisTemplate.class);
		OtpProperties otpProps = new OtpProperties();
		otpProps.setRateLimitMaxRequests(3);
		otpProps.setRateLimitWindowMinutes(10);
		OtpRateLimiter limiter = new OtpRateLimiter(redis, otpProps);
		when(redis.execute(any(RedisScript.class), any(List.class), any())).thenReturn(1L);
		limiter.checkAndConsume("+919876543210");
		when(redis.execute(any(RedisScript.class), any(List.class), any())).thenReturn(4L);
		assertThatThrownBy(() -> limiter.checkAndConsume("+919876543210"))
				.isInstanceOf(RateLimitExceededException.class);

		// BootstrapAdminRunner
		UserRepository userRepo = mock(UserRepository.class);
		PasswordEncoder encoder = mock(PasswordEncoder.class);
		BootstrapAdminProperties bootProps = new BootstrapAdminProperties();
		BootstrapAdminRunner runner = new BootstrapAdminRunner(bootProps, userRepo, encoder);
		runner.run(null); // blank config -> no-op

		bootProps.setEmail("admin@test.in");
		bootProps.setPhone("+919999999999");
		bootProps.setPassword("pass");
		when(userRepo.findByEmailIgnoreCase("admin@test.in")).thenReturn(Optional.empty());
		when(userRepo.findByPhone("+919999999999")).thenReturn(Optional.empty());
		when(encoder.encode("pass")).thenReturn("hashed");
		when(userRepo.save(any(UserEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		runner.run(null);
	}
}
