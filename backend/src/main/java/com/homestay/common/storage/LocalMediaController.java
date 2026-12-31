package com.homestay.common.storage;

import com.homestay.common.exception.BadRequestException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves public property media in local development when Cloudflare R2 is stubbed.
 */
@RestController
public class LocalMediaController {

	private static final Pattern SAFE_MEDIA_KEY = Pattern.compile("^[a-zA-Z0-9/_.-]+$");
	private final ObjectStorageAdapter storageAdapter;

	public LocalMediaController(ObjectStorageAdapter storageAdapter) {
		this.storageAdapter = storageAdapter;
	}

	@GetMapping("/media/**")
	public ResponseEntity<byte[]> getPublicMedia(HttpServletRequest request) {
		String prefix = "/media/";
		String uri = request.getRequestURI();
		String key = uri.startsWith(prefix) ? uri.substring(prefix.length()) : uri;
		if (key.isBlank()
				|| key.startsWith("/")
				|| key.contains("//")
				|| key.contains("..")
				|| uri.toLowerCase(Locale.ROOT).contains("%2e")
				|| !SAFE_MEDIA_KEY.matcher(key).matches()) {
			throw new BadRequestException("INVALID_MEDIA_KEY", "Invalid media object key");
		}
		byte[] bytes = storageAdapter.readLocalPublicMedia(key);
		MediaType contentType = detectMediaType(key);
		return ResponseEntity.ok()
				.cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic())
				.contentType(contentType)
				.body(bytes);
	}

	private static MediaType detectMediaType(String key) {
		String lower = key.toLowerCase(Locale.ROOT);
		if (lower.endsWith(".webp")) {
			return MediaType.parseMediaType("image/webp");
		}
		if (lower.endsWith(".avif")) {
			return MediaType.parseMediaType("image/avif");
		}
		if (lower.endsWith(".png")) {
			return MediaType.IMAGE_PNG;
		}
		return MediaType.IMAGE_JPEG;
	}
}
