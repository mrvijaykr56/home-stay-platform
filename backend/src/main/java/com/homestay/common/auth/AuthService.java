package com.homestay.common.auth;

import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.auth.dto.AuthResponse;
import com.homestay.common.auth.dto.OtpSendResponse;
import com.homestay.common.auth.dto.UserSummaryDto;
import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.OtpProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.UnauthorizedException;
import com.homestay.common.security.JwtTokenProvider;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

	private static final SecureRandom SECURE_RANDOM = new SecureRandom();
	private static final Pattern INDIAN_10_DIGIT = Pattern.compile("^[6-9]\\d{9}$");
	private static final Pattern E164_NO_PLUS = Pattern.compile("^91[6-9]\\d{9}$");
	private static final Pattern E164 = Pattern.compile("^\\+[1-9]\\d{7,14}$");
	private static final String DUMMY_BCRYPT_HASH = "$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5E2Y9qK6fV3n7t0M7J9sY0e4e8Z2a";
	private static final int MAX_LOGIN_FAILURES = 10;
	private static final long LOGIN_WINDOW_SECONDS = 600L;

	private static final DefaultRedisScript<Long> VERIFY_AND_CONSUME_OTP_SCRIPT = new DefaultRedisScript<>(
			"""
			local stored = redis.call('GET', KEYS[1])
			if not stored then
			    return 0
			end
			local attempts = redis.call('INCR', KEYS[2])
			if attempts == 1 then
			    redis.call('EXPIRE', KEYS[2], tonumber(ARGV[1]))
			end
			if attempts > tonumber(ARGV[2]) then
			    redis.call('DEL', KEYS[1])
			    redis.call('DEL', KEYS[2])
			    return -1
			end
			if stored == ARGV[3] then
			    redis.call('DEL', KEYS[1])
			    redis.call('DEL', KEYS[2])
			    return 1
			end
			return 0
			""",
			Long.class
	);

	private static final DefaultRedisScript<Long> INCREMENT_LOGIN_FAIL_SCRIPT = new DefaultRedisScript<>(
			"""
			local current = redis.call('INCR', KEYS[1])
			if current == 1 then
			    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
			end
			return current
			""",
			Long.class
	);

	private final UserRepository userRepository;
	private final StringRedisTemplate redisTemplate;
	private final OtpRateLimiter otpRateLimiter;
	private final OtpDeliveryAdapter otpDeliveryAdapter;
	private final JwtTokenProvider jwtTokenProvider;
	private final PasswordEncoder passwordEncoder;
	private final OtpProperties otpProperties;
	private final AuthProperties authProperties;
	private final SecurityEventLogger securityEventLogger;

	public AuthService(
			UserRepository userRepository,
			StringRedisTemplate redisTemplate,
			OtpRateLimiter otpRateLimiter,
			OtpDeliveryAdapter otpDeliveryAdapter,
			JwtTokenProvider jwtTokenProvider,
			PasswordEncoder passwordEncoder,
			OtpProperties otpProperties,
			AuthProperties authProperties) {
		this(userRepository, redisTemplate, otpRateLimiter, otpDeliveryAdapter,
				jwtTokenProvider, passwordEncoder, otpProperties, authProperties, new SecurityEventLogger());
	}

	@Autowired
	public AuthService(
			UserRepository userRepository,
			StringRedisTemplate redisTemplate,
			OtpRateLimiter otpRateLimiter,
			OtpDeliveryAdapter otpDeliveryAdapter,
			JwtTokenProvider jwtTokenProvider,
			PasswordEncoder passwordEncoder,
			OtpProperties otpProperties,
			AuthProperties authProperties,
			SecurityEventLogger securityEventLogger) {
		this.userRepository = userRepository;
		this.redisTemplate = redisTemplate;
		this.otpRateLimiter = otpRateLimiter;
		this.otpDeliveryAdapter = otpDeliveryAdapter;
		this.jwtTokenProvider = jwtTokenProvider;
		this.passwordEncoder = passwordEncoder;
		this.otpProperties = otpProperties;
		this.authProperties = authProperties;
		this.securityEventLogger = securityEventLogger;
	}

	public OtpSendResponse sendOtp(String rawPhone) {
		return sendOtp(rawPhone, null);
	}

	public OtpSendResponse sendOtp(String rawPhone, String clientIp) {
		String normalizedPhone = normalizePhone(rawPhone);
		otpRateLimiter.checkSendQuota(normalizedPhone, clientIp);

		String otpCode = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
		Duration ttl = Duration.ofSeconds(otpProperties.getTtlSeconds());
		redisTemplate.opsForValue().set(otpCodeKey(normalizedPhone), sha256Hex(otpCode), ttl);
		redisTemplate.delete(otpAttemptsKey(normalizedPhone));

		otpDeliveryAdapter.sendOtp(normalizedPhone, otpCode, otpProperties.getTtlSeconds());
		return new OtpSendResponse(otpProperties.getTtlSeconds());
	}

	public AuthTokens verifyOtp(String rawPhone, String otpCode) {
		return verifyOtp(rawPhone, otpCode, null);
	}

	public AuthTokens verifyOtp(String rawPhone, String otpCode, String clientIp) {
		otpRateLimiter.checkVerifyIpQuota(clientIp);
		if (otpCode == null || otpCode.isBlank()) {
			securityEventLogger.logEvent("OTP_VERIFY_FAILED", "/api/v1/auth/otp/verify", "unknown", "blank_otp");
			throw new UnauthorizedException("OTP_INVALID", "OTP is invalid or has expired");
		}
		String normalizedPhone = normalizePhone(rawPhone);
		String codeKey = otpCodeKey(normalizedPhone);
		String attemptsKey = otpAttemptsKey(normalizedPhone);
		String candidateHash = sha256Hex(otpCode.trim());

		Long result = redisTemplate.execute(
				VERIFY_AND_CONSUME_OTP_SCRIPT,
				List.of(codeKey, attemptsKey),
				String.valueOf(otpProperties.getTtlSeconds()),
				String.valueOf(otpProperties.getMaxVerifyAttempts()),
				candidateHash);
		if (result == null || result == 0L) {
			securityEventLogger.logEvent("OTP_VERIFY_FAILED", "/api/v1/auth/otp/verify",
					SecurityEventLogger.maskPhone(normalizedPhone), "invalid_or_expired");
			throw new UnauthorizedException("OTP_INVALID", "OTP is invalid or has expired");
		}
		if (result < 0L) {
			securityEventLogger.logEvent("OTP_MAX_ATTEMPTS", "/api/v1/auth/otp/verify",
					SecurityEventLogger.maskPhone(normalizedPhone), "locked_out");
			throw new UnauthorizedException("OTP_MAX_ATTEMPTS", "Maximum OTP verification attempts exceeded");
		}

		UserEntity user = userRepository.findByPhone(normalizedPhone)
				.orElseGet(() -> createGuestUserHandlingRace(normalizedPhone));
		if (!user.isActive()) {
			securityEventLogger.logEvent("ACCOUNT_INACTIVE_OTP", "/api/v1/auth/otp/verify",
					String.valueOf(user.getId()), "inactive_user");
			throw new ForbiddenException("ACCOUNT_INACTIVE", "User account is deactivated");
		}
		return issueTokens(user);
	}

	public AuthTokens loginWithPassword(String email, String rawPassword) {
		if (email == null || email.isBlank() || rawPassword == null || rawPassword.isBlank()) {
			securityEventLogger.logEvent("LOGIN_FAILED", "/api/v1/auth/login", "unknown", "blank_credentials");
			throw new UnauthorizedException("INVALID_CREDENTIALS", "Invalid email or password");
		}
		String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
		String rateKey = "auth:login:fail:" + sha256Hex(normalizedEmail);
		String existingFailures = redisTemplate.opsForValue().get(rateKey);
		if (existingFailures != null && Long.parseLong(existingFailures) >= MAX_LOGIN_FAILURES) {
			Long ttl = redisTemplate.getExpire(rateKey, java.util.concurrent.TimeUnit.SECONDS);
			long retryAfter = (ttl != null && ttl > 0L) ? ttl : LOGIN_WINDOW_SECONDS;
			securityEventLogger.logEvent("LOGIN_RATE_LIMIT_EXCEEDED", "/api/v1/auth/login",
					SecurityEventLogger.maskEmail(normalizedEmail), "failures=" + existingFailures);
			throw new com.homestay.common.exception.RateLimitExceededException(
					"LOGIN_RATE_LIMIT_EXCEEDED",
					"Too many failed login attempts. Please try again later.",
					retryAfter);
		}

		UserEntity user = userRepository.findByEmailIgnoreCase(normalizedEmail).orElse(null);
		String hashToCheck = (user != null && user.getPasswordHash() != null)
				? user.getPasswordHash()
				: DUMMY_BCRYPT_HASH;
		boolean passwordMatches = passwordEncoder.matches(rawPassword, hashToCheck);
		if (user == null || user.getPasswordHash() == null || !passwordMatches) {
			redisTemplate.execute(INCREMENT_LOGIN_FAIL_SCRIPT, List.of(rateKey), String.valueOf(LOGIN_WINDOW_SECONDS));
			securityEventLogger.logEvent("LOGIN_FAILED", "/api/v1/auth/login",
					SecurityEventLogger.maskEmail(normalizedEmail), "bad_credentials");
			throw new UnauthorizedException("INVALID_CREDENTIALS", "Invalid email or password");
		}
		if (!user.isActive()) {
			securityEventLogger.logEvent("ACCOUNT_INACTIVE_LOGIN", "/api/v1/auth/login",
					String.valueOf(user.getId()), "inactive_user");
			throw new ForbiddenException("ACCOUNT_INACTIVE", "User account is deactivated");
		}
		redisTemplate.delete(rateKey);
		return issueTokens(user);
	}

	public AuthTokens refreshSession(String rawRefreshToken) {
		if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
			throw new UnauthorizedException("REFRESH_TOKEN_MISSING", "Refresh token cookie is missing");
		}
		String tokenKey = refreshKey(sha256Hex(rawRefreshToken.trim()));
		String userIdStr = redisTemplate.opsForValue().getAndDelete(tokenKey);
		if (userIdStr == null) {
			securityEventLogger.logEvent("REFRESH_TOKEN_INVALID", "/api/v1/auth/refresh", "cookie", "unknown_or_reused");
			throw new UnauthorizedException("REFRESH_TOKEN_INVALID", "Refresh token is invalid or expired");
		}
		UUID userId = UUID.fromString(userIdStr);
		UserEntity user = userRepository.findById(userId)
				.orElseThrow(() -> new UnauthorizedException("USER_NOT_FOUND", "User no longer exists"));
		if (!user.isActive()) {
			securityEventLogger.logEvent("ACCOUNT_INACTIVE_REFRESH", "/api/v1/auth/refresh",
					String.valueOf(user.getId()), "inactive_user");
			throw new ForbiddenException("ACCOUNT_INACTIVE", "User account is deactivated");
		}
		return issueTokens(user);
	}

	public void logout(String rawRefreshToken) {
		if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
			redisTemplate.delete(refreshKey(sha256Hex(rawRefreshToken.trim())));
		}
	}

	@Transactional(readOnly = true)
	public UserSummaryDto getProfile(UUID userId) {
		UserEntity user = userRepository.findById(userId)
				.orElseThrow(() -> new UnauthorizedException("USER_NOT_FOUND", "User no longer exists"));
		return UserSummaryDto.from(user);
	}

	private AuthTokens issueTokens(UserEntity user) {
		String accessToken = jwtTokenProvider.generateAccessToken(user);
		String refreshToken = jwtTokenProvider.generateOpaqueRefreshToken();
		Duration refreshTtl = Duration.ofDays(authProperties.getRefreshTtlDays());
		redisTemplate.opsForValue().set(refreshKey(sha256Hex(refreshToken)), user.getId().toString(), refreshTtl);
		return new AuthTokens(new AuthResponse(accessToken, UserSummaryDto.from(user)), refreshToken);
	}

	private UserEntity createGuestUserHandlingRace(String normalizedPhone) {
		try {
			return createGuestUser(normalizedPhone);
		}
		catch (DataIntegrityViolationException ex) {
			return userRepository.findByPhone(normalizedPhone).orElseThrow(() -> ex);
		}
	}

	private UserEntity createGuestUser(String normalizedPhone) {
		UserEntity user = new UserEntity();
		String last4 = normalizedPhone.length() >= 4
				? normalizedPhone.substring(normalizedPhone.length() - 4)
				: normalizedPhone;
		user.setFullName("Guest " + last4);
		user.setPhone(normalizedPhone);
		user.setRole(UserRole.GUEST);
		user.setActive(true);
		return userRepository.save(user);
	}

	public static String normalizePhone(String rawPhone) {
		if (rawPhone == null) {
			throw new BadRequestException("INVALID_PHONE", "Phone number is required");
		}
		String cleaned = rawPhone.replaceAll("[\\s\\-()]", "");
		if (INDIAN_10_DIGIT.matcher(cleaned).matches()) {
			return "+91" + cleaned;
		}
		if (E164_NO_PLUS.matcher(cleaned).matches()) {
			return "+" + cleaned;
		}
		if (E164.matcher(cleaned).matches()) {
			return cleaned;
		}
		throw new BadRequestException("INVALID_PHONE", "Invalid phone number format");
	}

	private static String otpCodeKey(String normalizedPhone) {
		return "otp:code:" + normalizedPhone;
	}

	private static String otpAttemptsKey(String normalizedPhone) {
		return "otp:attempts:" + normalizedPhone;
	}

	private static String refreshKey(String tokenHash) {
		return "auth:refresh:" + tokenHash;
	}

	static String sha256Hex(String value) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			byte[] hashed = digest.digest(value.getBytes(StandardCharsets.UTF_8));
			return HexFormat.of().formatHex(hashed);
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 unavailable", ex);
		}
	}

	public record AuthTokens(AuthResponse response, String refreshToken) {
	}
}
