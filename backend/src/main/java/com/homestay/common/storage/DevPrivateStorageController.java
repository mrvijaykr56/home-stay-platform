package com.homestay.common.storage;

import java.util.Locale;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Streams private KYC or inspection files in dev profile only when presented with a valid HMAC-signed URL token.
 */
@RestController
@Profile("dev")
@RequestMapping("/api/v1/dev/storage")
public class DevPrivateStorageController {

	private final DevSignedStorageAdapter devStorageAdapter;

	public DevPrivateStorageController(DevSignedStorageAdapter devStorageAdapter) {
		this.devStorageAdapter = devStorageAdapter;
	}

	@GetMapping("/private")
	public ResponseEntity<byte[]> downloadPrivate(
			@RequestParam("key") String key,
			@RequestParam("expires") long expires,
			@RequestParam("sig") String sig) {
		byte[] bytes = devStorageAdapter.verifyAndReadPrivateObject(key, expires, sig);
		return ResponseEntity.ok()
				.cacheControl(CacheControl.noStore())
				.contentType(detectContentType(key))
				.header(HttpHeaders.CONTENT_DISPOSITION, "inline")
				.body(bytes);
	}

	private static MediaType detectContentType(String key) {
		String lower = key == null ? "" : key.toLowerCase(Locale.ROOT);
		if (lower.endsWith(".pdf")) {
			return MediaType.APPLICATION_PDF;
		}
		if (lower.endsWith(".png")) {
			return MediaType.IMAGE_PNG;
		}
		if (lower.endsWith(".webp")) {
			return MediaType.parseMediaType("image/webp");
		}
		return MediaType.IMAGE_JPEG;
	}
}
