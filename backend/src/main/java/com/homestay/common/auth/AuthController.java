package com.homestay.common.auth;

import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.auth.dto.AuthResponse;
import com.homestay.common.auth.dto.OtpSendRequest;
import com.homestay.common.auth.dto.OtpSendResponse;
import com.homestay.common.auth.dto.OtpVerifyRequest;
import com.homestay.common.auth.dto.PasswordLoginRequest;
import com.homestay.common.auth.dto.UserSummaryDto;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.CorsProperties;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Autowired;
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
	private final CorsProperties corsProperties;
	private final SecurityEventLogger securityEventLogger;

	public AuthController(AuthService authService, AuthProperties authProperties) {
		this(authService, authProperties, defaultCors(), new SecurityEventLogger());
	}

	@Autowired
	public AuthController(
			AuthService authService,
			AuthProperties authProperties,
			CorsProperties corsProperties,
			SecurityEventLogger securityEventLogger) {
		this.authService = authService;
		this.authProperties = authProperties;
		this.corsProperties = corsProperties;
		this.securityEventLogger = securityEventLogger;
	}

	public ResponseEntity<OtpSendResponse> sendOtp(OtpSendRequest request) {
		return sendOtp(request, null);
	}

	@PostMapping("/otp/send")
	public ResponseEntity<OtpSendResponse> sendOtp(
			@Valid @RequestBody OtpSendRequest request,
			HttpServletRequest httpRequest) {
		OtpSendResponse resp = httpRequest == null
				? authService.sendOtp(request.phone())
				: authService.sendOtp(request.phone(), httpRequest.getRemoteAddr());
		return ResponseEntity.ok(resp);
	}

	public ResponseEntity<AuthResponse> verifyOtp(OtpVerifyRequest request) {
		return verifyOtp(request, null);
	}

	@PostMapping("/otp/verify")
	public ResponseEntity<AuthResponse> verifyOtp(
			@Valid @RequestBody OtpVerifyRequest request,
			HttpServletRequest httpRequest) {
		AuthService.AuthTokens tokens = httpRequest == null
				? authService.verifyOtp(request.phone(), request.otp())
				: authService.verifyOtp(request.phone(), request.otp(), httpRequest.getRemoteAddr());
		return buildAuthResponse(tokens);
	}

	@PostMapping("/login")
	public ResponseEntity<AuthResponse> login(@Valid @RequestBody PasswordLoginRequest request) {
		AuthService.AuthTokens tokens = authService.loginWithPassword(request.email(), request.password());
		return buildAuthResponse(tokens);
	}

	public ResponseEntity<AuthResponse> refresh(String refreshToken) {
		return refresh(refreshToken, null);
	}

	@PostMapping("/refresh")
	public ResponseEntity<AuthResponse> refresh(
			@CookieValue(name = REFRESH_COOKIE_NAME, required = false) String refreshToken,
			HttpServletRequest httpRequest) {
		validateCookieOrigin(httpRequest, "/api/v1/auth/refresh");
		AuthService.AuthTokens tokens = authService.refreshSession(refreshToken);
		return buildAuthResponse(tokens);
	}

	public ResponseEntity<Void> logout(String refreshToken) {
		return logout(refreshToken, null);
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(
			@CookieValue(name = REFRESH_COOKIE_NAME, required = false) String refreshToken,
			HttpServletRequest httpRequest) {
		validateCookieOrigin(httpRequest, "/api/v1/auth/logout");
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

	private void validateCookieOrigin(HttpServletRequest request, String path) {
		if (request == null) {
			return;
		}
		String rawOrigin = request.getHeader(HttpHeaders.ORIGIN);
		if (rawOrigin == null || rawOrigin.isBlank()) {
			String referer = request.getHeader(HttpHeaders.REFERER);
			if (referer != null && !referer.isBlank()) {
				rawOrigin = extractOrigin(referer);
			}
		}
		if (rawOrigin == null || rawOrigin.isBlank()) {
			return;
		}
		String normalizedOrigin = extractOrigin(rawOrigin);
		String requestOrigin = buildRequestOrigin(request);
		boolean allowed = normalizedOrigin != null && (normalizedOrigin.equalsIgnoreCase(requestOrigin)
				|| (corsProperties.getAllowedOrigins() != null
						&& corsProperties.getAllowedOrigins().stream()
								.anyMatch(o -> normalizedOrigin.equalsIgnoreCase(extractOrigin(o)))));
		if (!allowed) {
			securityEventLogger.logEvent("ORIGIN_MISMATCH_CSRF", path, "cookie", "origin=" + rawOrigin);
			throw new ForbiddenException("ORIGIN_NOT_ALLOWED",
					"Cross-site origin is not allowed for cookie session requests");
		}
	}

	private static String buildRequestOrigin(HttpServletRequest request) {
		String scheme = request.getScheme();
		int port = request.getServerPort();
		boolean defaultPort = ("http".equalsIgnoreCase(scheme) && port == 80)
				|| ("https".equalsIgnoreCase(scheme) && port == 443)
				|| port <= 0;
		return defaultPort
				? scheme + "://" + request.getServerName()
				: scheme + "://" + request.getServerName() + ":" + port;
	}

	private static String extractOrigin(String url) {
		try {
			URI u = URI.create(url.trim());
			if (u.getScheme() == null || u.getHost() == null) {
				return null;
			}
			return u.getPort() > 0
					? u.getScheme() + "://" + u.getHost() + ":" + u.getPort()
					: u.getScheme() + "://" + u.getHost();
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

	private static CorsProperties defaultCors() {
		CorsProperties props = new CorsProperties();
		props.setAllowedOrigins(java.util.List.of("http://localhost:4200"));
		return props;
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
