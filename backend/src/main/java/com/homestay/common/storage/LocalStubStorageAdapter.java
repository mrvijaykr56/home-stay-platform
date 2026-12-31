package com.homestay.common.storage;

import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;

/**
 * Local filesystem stub used when R2 endpoint/credentials are not configured in dev/test environments.
 * Keeps public media and private KYC directories strictly isolated.
 */
public class LocalStubStorageAdapter implements ObjectStorageAdapter {

	private final Path publicRoot;
	private final Path privateRoot;
	private final String cdnBaseUrl;

	public LocalStubStorageAdapter(StorageProperties props) {
		Path root = Path.of(props.getLocalRootDir()).toAbsolutePath().normalize();
		this.publicRoot = root.resolve("public-media").normalize();
		this.privateRoot = root.resolve("private-kyc").normalize();
		this.cdnBaseUrl = props.getPublicMediaCdnBaseUrl().replaceAll("/+$", "");
	}

	@Override
	public StorageResult uploadPublicMedia(String objectKey, byte[] content, String contentType) {
		Path target = resolveSafe(publicRoot, objectKey);
		writeBytes(target, content);
		return new StorageResult(objectKey, cdnBaseUrl + "/" + objectKey);
	}

	@Override
	public void deletePublicMedia(String objectKey) {
		Path target = resolveSafe(publicRoot, objectKey);
		try {
			Files.deleteIfExists(target);
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to delete local media file", ex);
		}
	}

	@Override
	public String uploadPrivateKyc(String objectKey, byte[] content, String contentType) {
		Path target = resolveSafe(privateRoot, objectKey);
		writeBytes(target, content);
		return objectKey;
	}

	@Override
	public void deletePrivateObject(String objectKey) {
		Path target = resolveSafe(privateRoot, objectKey);
		try {
			Files.deleteIfExists(target);
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to delete local private file", ex);
		}
	}

	@Override
	public String generatePrivateKycPresignedUrl(String objectKey, Duration ttl) {
		resolveSafe(privateRoot, objectKey);
		if (ttl == null || ttl.isZero() || ttl.isNegative() || ttl.compareTo(Duration.ofMinutes(5)) > 0) {
			throw new BadRequestException("INVALID_SIGNED_URL_TTL", "Presigned URL TTL must be between 1 second and 5 minutes");
		}
		return "local-private://" + objectKey + "?expiresIn=" + ttl.toSeconds() + "&nonce=" + UUID.randomUUID();
	}

	@Override
	public byte[] readPrivateObject(String objectKey) {
		Path target = resolveSafe(privateRoot, objectKey);
		if (!Files.exists(target)) {
			throw new ResourceNotFoundException("PRIVATE_OBJECT_NOT_FOUND", "Private object not found");
		}
		try {
			return Files.readAllBytes(target);
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to read private object", ex);
		}
	}

	@Override
	public byte[] readLocalPublicMedia(String objectKey) {
		Path target = resolveSafe(publicRoot, objectKey);
		if (!Files.exists(target)) {
			throw new ResourceNotFoundException("MEDIA_NOT_FOUND", "Media object not found");
		}
		try {
			return Files.readAllBytes(target);
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to read local media file", ex);
		}
	}

	private static Path resolveSafe(Path root, String objectKey) {
		if (objectKey == null || objectKey.isBlank() || objectKey.startsWith("/") || objectKey.contains("\\")
				|| objectKey.contains("..")) {
			throw new BadRequestException("INVALID_STORAGE_KEY", "Invalid storage object key");
		}
		Path resolved = root.resolve(objectKey).normalize();
		if (!resolved.startsWith(root) || resolved.equals(root)) {
			throw new BadRequestException("INVALID_STORAGE_KEY", "Invalid storage path traversal");
		}
		return resolved;
	}

	private static void writeBytes(Path target, byte[] content) {
		try {
			Files.createDirectories(target.getParent());
			Files.write(target, content);
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to write storage object", ex);
		}
	}
}
