package com.homestay.common.security;

import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Compact RFC 7515/7519 HS256 JWT issuer & verifier implemented over standard JCA HMAC-SHA256.
 * Rejects multi-part JWE tokens, compression headers ({@code zip}), and oversized tokens before parsing.
 */
@Component
public class JwtTokenProvider {

	public static final String ISSUER = "homestay-platform";
	static final int MAX_TOKEN_LENGTH = 8192;
	private static final String HMAC_ALG = "HmacSHA256";
	private static final SecureRandom SECURE_RANDOM = new SecureRandom();
	private static final Base64.Encoder B64_URL_ENC = Base64.getUrlEncoder().withoutPadding();
	private static final Base64.Decoder B64_URL_DEC = Base64.getUrlDecoder();
	private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};
	private static final String ENCODED_HS256_HEADER =
			B64_URL_ENC.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

	private final SecretKeySpec signingKey;
	private final AuthProperties authProperties;
	private final ObjectMapper objectMapper;

	public JwtTokenProvider(AuthProperties authProperties) {
		this.authProperties = authProperties;
		this.objectMapper = new ObjectMapper();
		byte[] secretBytes = authProperties.getJwtSecret().getBytes(StandardCharsets.UTF_8);
		if (secretBytes.length < 32) {
			throw new IllegalArgumentException("JWT secret must be at least 32 bytes for HS256");
		}
		this.signingKey = new SecretKeySpec(secretBytes, HMAC_ALG);
	}

	public String generateAccessToken(UserEntity user) {
		Instant now = Instant.now();
		Instant expiresAt = now.plus(authProperties.getAccessTtlMinutes(), ChronoUnit.MINUTES);
		Map<String, Object> claims = new LinkedHashMap<>();
		claims.put("iss", ISSUER);
		claims.put("jti", UUID.randomUUID().toString());
		claims.put("sub", user.getId().toString());
		claims.put("role", user.getRole().name());
		if (user.getPhone() != null) {
			claims.put("phone", user.getPhone());
		}
		if (user.getEmail() != null) {
			claims.put("email", user.getEmail());
		}
		claims.put("type", "access");
		claims.put("iat", now.getEpochSecond());
		claims.put("exp", expiresAt.getEpochSecond());

		String payloadJson = objectMapper.writeValueAsString(claims);
		String signingInput = ENCODED_HS256_HEADER + "." + B64_URL_ENC.encodeToString(
				payloadJson.getBytes(StandardCharsets.UTF_8));
		String signature = B64_URL_ENC.encodeToString(hmacSha256(signingInput));
		return signingInput + "." + signature;
	}

	public String generateOpaqueRefreshToken() {
		byte[] bytes = new byte[32];
		SECURE_RANDOM.nextBytes(bytes);
		return B64_URL_ENC.encodeToString(bytes);
	}

	public AuthenticatedUser parseAccessToken(String token) {
		if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
			throw new IllegalArgumentException("Token missing or exceeds maximum allowed size");
		}
		int firstDot = token.indexOf('.');
		int secondDot = firstDot > 0 ? token.indexOf('.', firstDot + 1) : -1;
		int thirdDot = secondDot > 0 ? token.indexOf('.', secondDot + 1) : -1;
		if (firstDot <= 0 || secondDot <= firstDot + 1 || thirdDot != -1
				|| secondDot + 1 >= token.length()) {
			throw new IllegalArgumentException("Malformed compact JWS structure");
		}

		String headerPart = token.substring(0, firstDot);
		String payloadPart = token.substring(firstDot + 1, secondDot);
		String sigPart = token.substring(secondDot + 1);

		Map<String, Object> header = decodeJsonPart(headerPart);
		if (header.containsKey("zip") || header.containsKey("enc") || header.containsKey("crit")) {
			throw new IllegalArgumentException("Unsupported JWT extension header");
		}
		if (!"HS256".equals(header.get("alg"))) {
			throw new IllegalArgumentException("Unsupported JWT signature algorithm");
		}

		byte[] expectedSig = hmacSha256(headerPart + "." + payloadPart);
		byte[] providedSig = B64_URL_DEC.decode(sigPart);
		if (!MessageDigest.isEqual(expectedSig, providedSig)) {
			throw new SecurityException("JWT signature verification failed");
		}

		Map<String, Object> claims = decodeJsonPart(payloadPart);
		if (!ISSUER.equals(claims.get("iss"))) {
			throw new IllegalArgumentException("Invalid token issuer");
		}
		Object jti = claims.get("jti");
		if (!(jti instanceof String jtiStr) || jtiStr.isBlank()) {
			throw new IllegalArgumentException("Missing token ID");
		}
		if (!"access".equals(claims.get("type"))) {
			throw new IllegalArgumentException("Invalid token type");
		}
		Object expObj = claims.get("exp");
		if (!(expObj instanceof Number expNum)) {
			throw new IllegalArgumentException("Missing token expiration");
		}
		if (Instant.now().getEpochSecond() >= expNum.longValue()) {
			throw new IllegalArgumentException("Access token expired");
		}

		UUID userId = UUID.fromString(String.valueOf(claims.get("sub")));
		UserRole role = UserRole.valueOf(String.valueOf(claims.get("role")));
		Object phoneObj = claims.get("phone");
		Object emailObj = claims.get("email");
		String phone = phoneObj instanceof String s ? s : null;
		String email = emailObj instanceof String s ? s : null;
		return new AuthenticatedUser(userId, role, phone, email);
	}

	private Map<String, Object> decodeJsonPart(String base64Url) {
		byte[] decoded = B64_URL_DEC.decode(base64Url);
		return objectMapper.readValue(decoded, MAP_TYPE);
	}

	private byte[] hmacSha256(String signingInput) {
		try {
			Mac mac = Mac.getInstance(HMAC_ALG);
			mac.init(signingKey);
			return mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("HS256 signing error", ex);
		}
	}
}
