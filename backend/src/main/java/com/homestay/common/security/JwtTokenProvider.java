package com.homestay.common.security;

import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Component;

@Component
public class JwtTokenProvider {

	public static final String ISSUER = "homestay-platform";
	private static final SecureRandom SECURE_RANDOM = new SecureRandom();
	private final SecretKey signingKey;
	private final AuthProperties authProperties;

	public JwtTokenProvider(AuthProperties authProperties) {
		this.authProperties = authProperties;
		this.signingKey = Keys.hmacShaKeyFor(authProperties.getJwtSecret().getBytes(StandardCharsets.UTF_8));
	}

	public String generateAccessToken(UserEntity user) {
		Instant now = Instant.now();
		Instant expiresAt = now.plus(authProperties.getAccessTtlMinutes(), ChronoUnit.MINUTES);
		return Jwts.builder()
				.issuer(ISSUER)
				.id(UUID.randomUUID().toString())
				.subject(user.getId().toString())
				.claim("role", user.getRole().name())
				.claim("phone", user.getPhone())
				.claim("email", user.getEmail())
				.claim("type", "access")
				.issuedAt(Date.from(now))
				.expiration(Date.from(expiresAt))
				.signWith(signingKey, Jwts.SIG.HS256)
				.compact();
	}

	public String generateOpaqueRefreshToken() {
		byte[] bytes = new byte[32];
		SECURE_RANDOM.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	public AuthenticatedUser parseAccessToken(String token) {
		Claims claims = Jwts.parser()
				.verifyWith(signingKey)
				.requireIssuer(ISSUER)
				.build()
				.parseSignedClaims(token)
				.getPayload();
		if (!"access".equals(claims.get("type", String.class))) {
			throw new IllegalArgumentException("Invalid token type");
		}
		UUID userId = UUID.fromString(claims.getSubject());
		UserRole role = UserRole.valueOf(claims.get("role", String.class));
		String phone = claims.get("phone", String.class);
		String email = claims.get("email", String.class);
		return new AuthenticatedUser(userId, role, phone, email);
	}
}
