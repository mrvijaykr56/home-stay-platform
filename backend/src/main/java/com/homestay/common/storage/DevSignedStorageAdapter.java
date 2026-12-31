package com.homestay.common.storage;

import com.homestay.common.audit.SecurityEventLogger;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.UnauthorizedException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Dev-profile local filesystem adapter issuing HMAC-signed HTTP download tokens for private KYC objects.
 */
public class DevSignedStorageAdapter extends LocalStubStorageAdapter {

	private final byte[] signingKeyBytes;
	private final SecurityEventLogger securityEventLogger = new SecurityEventLogger();

	public DevSignedStorageAdapter(StorageProperties props, String signingSecret) {
		super(props);
		String secret = signingSecret != null && !signingSecret.isBlank()
				? signingSecret
				: "local-dev-signed-storage-secret";
		this.signingKeyBytes = secret.getBytes(StandardCharsets.UTF_8);
	}

	@Override
	public String generatePrivateKycPresignedUrl(String objectKey, Duration ttl) {
		if (objectKey == null || objectKey.isBlank() || objectKey.startsWith("/") || objectKey.contains("\\")
				|| objectKey.contains("..")) {
			throw new BadRequestException("INVALID_STORAGE_KEY", "Invalid storage object key");
		}
		if (ttl == null || ttl.isZero() || ttl.isNegative() || ttl.compareTo(Duration.ofMinutes(5)) > 0) {
			throw new BadRequestException("INVALID_SIGNED_URL_TTL", "Presigned URL TTL must be between 1 second and 5 minutes");
		}
		long expiresEpoch = Instant.now().plus(ttl).getEpochSecond();
		String signature = signToken(objectKey, expiresEpoch);
		return "/api/v1/dev/storage/private?key="
				+ URLEncoder.encode(objectKey, StandardCharsets.UTF_8)
				+ "&expires=" + expiresEpoch
				+ "&expiresIn=" + ttl.toSeconds()
				+ "&sig=" + signature;
	}

	public byte[] verifyAndReadPrivateObject(String objectKey, long expiresEpoch, String providedSignature) {
		if (providedSignature == null || providedSignature.isBlank()) {
			securityEventLogger.logEvent("SIGNED_STORAGE_INVALID_SIGNATURE", "/api/v1/dev/storage/private", "signed_url", "missing_sig");
			throw new UnauthorizedException("INVALID_STORAGE_SIGNATURE", "Missing signed storage signature");
		}
		if (Instant.now().getEpochSecond() > expiresEpoch) {
			securityEventLogger.logEvent("SIGNED_STORAGE_EXPIRED", "/api/v1/dev/storage/private", "signed_url", "expired");
			throw new UnauthorizedException("SIGNED_URL_EXPIRED", "Pre-signed URL has expired");
		}
		String expected = signToken(objectKey, expiresEpoch);
		boolean matches = MessageDigest.isEqual(
				expected.getBytes(StandardCharsets.UTF_8),
				providedSignature.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
		if (!matches) {
			securityEventLogger.logEvent("SIGNED_STORAGE_INVALID_SIGNATURE", "/api/v1/dev/storage/private", "signed_url", "hmac_mismatch");
			throw new UnauthorizedException("INVALID_STORAGE_SIGNATURE", "Invalid signed storage signature");
		}
		return readPrivateObject(objectKey);
	}

	private String signToken(String objectKey, long expiresEpoch) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(signingKeyBytes, "HmacSHA256"));
			byte[] raw = mac.doFinal((objectKey + "|" + expiresEpoch).getBytes(StandardCharsets.UTF_8));
			return HexFormat.of().formatHex(raw);
		}
		catch (NoSuchAlgorithmException | InvalidKeyException ex) {
			throw new IllegalStateException("Unable to sign dev storage token", ex);
		}
	}
}
