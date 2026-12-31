package com.homestay.common.config;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.storage")
public class StorageProperties {

	private String r2Endpoint = "";
	private String r2Region = "auto";
	private String r2AccessKeyId = "";
	private String r2SecretAccessKey = "";
	private String publicMediaBucket = "homestay-public-media";
	private String publicMediaCdnBaseUrl = "http://localhost:8080/media";
	private String privateKycBucket = "homestay-private-kyc";
	private String localRootDir = ".local-storage";

	@PostConstruct
	void validate() {
		boolean anyR2 = hasText(r2Endpoint) || hasText(r2AccessKeyId) || hasText(r2SecretAccessKey);
		if (anyR2 && !isR2Configured()) {
			throw new IllegalStateException("Partial Cloudflare R2 config detected: set R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY together");
		}
		if (publicMediaBucket != null && publicMediaBucket.equals(privateKycBucket)) {
			throw new IllegalStateException("Public media bucket and private KYC bucket must be distinct");
		}
	}

	private static boolean hasText(String value) {
		return value != null && !value.isBlank();
	}

	public String getR2Endpoint() {
		return r2Endpoint;
	}

	public void setR2Endpoint(String r2Endpoint) {
		this.r2Endpoint = r2Endpoint;
	}

	public String getR2Region() {
		return r2Region;
	}

	public void setR2Region(String r2Region) {
		this.r2Region = r2Region;
	}

	public String getR2AccessKeyId() {
		return r2AccessKeyId;
	}

	public void setR2AccessKeyId(String r2AccessKeyId) {
		this.r2AccessKeyId = r2AccessKeyId;
	}

	public String getR2SecretAccessKey() {
		return r2SecretAccessKey;
	}

	public void setR2SecretAccessKey(String r2SecretAccessKey) {
		this.r2SecretAccessKey = r2SecretAccessKey;
	}

	public String getPublicMediaBucket() {
		return publicMediaBucket;
	}

	public void setPublicMediaBucket(String publicMediaBucket) {
		this.publicMediaBucket = publicMediaBucket;
	}

	public String getPublicMediaCdnBaseUrl() {
		return publicMediaCdnBaseUrl;
	}

	public void setPublicMediaCdnBaseUrl(String publicMediaCdnBaseUrl) {
		this.publicMediaCdnBaseUrl = publicMediaCdnBaseUrl;
	}

	public String getPrivateKycBucket() {
		return privateKycBucket;
	}

	public void setPrivateKycBucket(String privateKycBucket) {
		this.privateKycBucket = privateKycBucket;
	}

	public String getLocalRootDir() {
		return localRootDir;
	}

	public void setLocalRootDir(String localRootDir) {
		this.localRootDir = localRootDir;
	}

	public boolean isR2Configured() {
		return r2Endpoint != null && !r2Endpoint.isBlank()
				&& r2AccessKeyId != null && !r2AccessKeyId.isBlank()
				&& r2SecretAccessKey != null && !r2SecretAccessKey.isBlank();
	}
}
