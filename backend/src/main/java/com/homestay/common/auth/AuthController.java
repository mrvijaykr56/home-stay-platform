package com.homestay.common.auth;

import com.homestay.common.auth.dto.AuthResponse;
import com.homestay.common.auth.dto.OtpSendRequest;
import com.homestay.common.auth.dto.OtpSendResponse;
import com.homestay.common.auth.dto.OtpVerifyRequest;
import com.homestay.common.auth.dto.PasswordLoginRequest;
import com.homestay.common.auth.dto.UserSummaryDto;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

	public static final String REFRESH_COOKIE_NAME = "homestay_refresh_token";
	private final AuthService authService;
	private final AuthProperties authProperties;

	public AuthController(AuthService authService, AuthProperties authProperties) {
		this.authService = authService;
		this.authProperties = authProperties;
	}

	@PostMapping("/otp/send")
	public ResponseEntity<OtpSendResponse> sendOtp(@Valid @RequestBody OtpSendRequest request) {
		return ResponseEntity.ok(authService.sendOtp(request.phone()));
	}

	@PostMapping("/otp/verify")
	public ResponseEntity<AuthResponse> verifyOtp(@Valid @RequestBody OtpVerifyRequest request) {
		AuthService.AuthTokens tokens = authService.verifyOtp(request.phone(), request.otp());
		return buildAuthResponse(tokens);
	}

	@PostMapping("/login")
	public ResponseEntity<AuthResponse> login(@Valid @RequestBody PasswordLoginRequest request) {
		AuthService.AuthTokens tokens = authService.loginWithPassword(request.email(), request.password());
		return buildAuthResponse(tokens);
	}

	@PostMapping("/refresh")
	public ResponseEntity<AuthResponse> refresh(
			@CookieValue(name = REFRESH_COOKIE_NAME, required = false) String refreshToken) {
		AuthService.AuthTokens tokens = authService.refreshSession(refreshToken);
		return buildAuthResponse(tokens);
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(
			@CookieValue(name = REFRESH_COOKIE_NAME, required = false) String refreshToken) {
		authService.logout(refreshToken);
		ResponseCookie cleared = ResponseCookie.from(REFRESH_COOKIE_NAME, "")
				.httpOnly(true)
				.secure(authProperties.isCookieSecure())
				.sameSite("Strict")
				.path("/api/v1/auth")
				.maxAge(Duration.ZERO)
				.build();
		return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cleared.toString()).build();
	}

	@GetMapping("/me")
	@PreAuthorize("isAuthenticated()")
	public ResponseEntity<UserSummaryDto> me(@AuthenticationPrincipal AuthenticatedUser principal) {
		return ResponseEntity.ok(authService.getProfile(principal.userId()));
	}

	private ResponseEntity<AuthResponse> buildAuthResponse(AuthService.AuthTokens tokens) {
		ResponseCookie refreshCookie = ResponseCookie.from(REFRESH_COOKIE_NAME, tokens.refreshToken())
				.httpOnly(true)
				.secure(authProperties.isCookieSecure())
				.sameSite("Strict")
				.path("/api/v1/auth")
				.maxAge(Duration.ofDays(authProperties.getRefreshTtlDays()))
				.build();
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
				.body(tokens.response());
	}
}
