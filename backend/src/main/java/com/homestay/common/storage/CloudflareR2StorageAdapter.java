package com.homestay.common.storage;

import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.security.OutboundUrlValidator;
import java.net.URI;
import java.time.Duration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

public class CloudflareR2StorageAdapter implements ObjectStorageAdapter, AutoCloseable {

	private final S3Client s3Client;
	private final S3Presigner s3Presigner;
	private final StorageProperties props;

	public CloudflareR2StorageAdapter(StorageProperties props) {
		this.props = props;
		AwsBasicCredentials credentials = AwsBasicCredentials.create(
				props.getR2AccessKeyId(),
				props.getR2SecretAccessKey());
		StaticCredentialsProvider credentialsProvider = StaticCredentialsProvider.create(credentials);
		URI endpointUri = OutboundUrlValidator.validateExternalUrl(
				props.getR2Endpoint(), true, "app.storage.r2-endpoint");
		Region region = Region.of(props.getR2Region());
		S3Configuration pathStyleConfig = S3Configuration.builder().pathStyleAccessEnabled(true).build();

		this.s3Client = S3Client.builder()
				.endpointOverride(endpointUri)
				.region(region)
				.credentialsProvider(credentialsProvider)
				.serviceConfiguration(pathStyleConfig)
				.build();

		this.s3Presigner = S3Presigner.builder()
				.endpointOverride(endpointUri)
				.region(region)
				.credentialsProvider(credentialsProvider)
				.serviceConfiguration(pathStyleConfig)
				.build();
	}

	@Override
	public StorageResult uploadPublicMedia(String objectKey, byte[] content, String contentType) {
		String safeKey = validateKey(objectKey);
		s3Client.putObject(
				PutObjectRequest.builder()
						.bucket(props.getPublicMediaBucket())
						.key(safeKey)
						.contentType(contentType)
						.cacheControl("public, max-age=31536000, immutable")
						.build(),
				RequestBody.fromBytes(content));
		String base = props.getPublicMediaCdnBaseUrl().replaceAll("/+$", "");
		return new StorageResult(safeKey, base + "/" + safeKey);
	}

	@Override
	public void deletePublicMedia(String objectKey) {
		String safeKey = validateKey(objectKey);
		s3Client.deleteObject(DeleteObjectRequest.builder()
				.bucket(props.getPublicMediaBucket())
				.key(safeKey)
				.build());
	}

	@Override
	public String uploadPrivateKyc(String objectKey, byte[] content, String contentType) {
		String safeKey = validateKey(objectKey);
		s3Client.putObject(
				PutObjectRequest.builder()
						.bucket(props.getPrivateKycBucket())
						.key(safeKey)
						.contentType(contentType)
						.build(),
				RequestBody.fromBytes(content));
		return safeKey;
	}

	@Override
	public void deletePrivateObject(String objectKey) {
		String safeKey = validateKey(objectKey);
		s3Client.deleteObject(DeleteObjectRequest.builder()
				.bucket(props.getPrivateKycBucket())
				.key(safeKey)
				.build());
	}

	@Override
	public String generatePrivateKycPresignedUrl(String objectKey, Duration ttl) {
		String safeKey = validateKey(objectKey);
		if (ttl == null || ttl.isZero() || ttl.isNegative() || ttl.compareTo(Duration.ofMinutes(5)) > 0) {
			throw new BadRequestException("INVALID_SIGNED_URL_TTL", "Presigned URL TTL must be between 1 second and 5 minutes");
		}
		GetObjectRequest getRequest = GetObjectRequest.builder()
				.bucket(props.getPrivateKycBucket())
				.key(safeKey)
				.build();
		GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
				.signatureDuration(ttl)
				.getObjectRequest(getRequest)
				.build();
		return s3Presigner.presignGetObject(presignRequest).url().toString();
	}

	@Override
	public byte[] readPrivateObject(String objectKey) {
		String safeKey = validateKey(objectKey);
		return s3Client.getObjectAsBytes(GetObjectRequest.builder()
				.bucket(props.getPrivateKycBucket())
				.key(safeKey)
				.build()).asByteArray();
	}

	@Override
	public byte[] readLocalPublicMedia(String objectKey) {
		throw new BadRequestException("MEDIA_SERVED_BY_CDN", "Media is served directly from Cloudflare R2 CDN");
	}

	@Override
	public void close() {
		s3Presigner.close();
		s3Client.close();
	}

	private static String validateKey(String objectKey) {
		if (objectKey == null || objectKey.isBlank() || objectKey.startsWith("/") || objectKey.contains("..")
				|| objectKey.contains("\\")) {
			throw new BadRequestException("INVALID_STORAGE_KEY", "Invalid storage object key");
		}
		return objectKey;
	}
}
