package com.homestay.common.storage;

import java.time.Duration;

public interface ObjectStorageAdapter {

	StorageResult uploadPublicMedia(String objectKey, byte[] content, String contentType);

	void deletePublicMedia(String objectKey);

	String uploadPrivateKyc(String objectKey, byte[] content, String contentType);

	default String uploadInvoice(String objectKey, byte[] content, String contentType) {
		return uploadPrivateKyc(objectKey, content, contentType);
	}

	default void deletePrivateObject(String objectKey) {
		// Optional compensating delete hook for adapters supporting private cleanup.
	}

	String generatePrivateKycPresignedUrl(String objectKey, Duration ttl);

	byte[] readPrivateObject(String objectKey);

	byte[] readLocalPublicMedia(String objectKey);
}
