package com.homestay.common.storage;

import com.homestay.common.exception.BadRequestException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves public property media (images, 360 panoramas, and walkthrough videos)
 * in local development when Cloudflare R2 is stubbed.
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
		String rangeHeader = request.getHeader(HttpHeaders.RANGE);
		if (rangeHeader != null && rangeHeader.startsWith("bytes=") && bytes.length > 0) {
			long total = bytes.length;
			long[] bounds = parseRange(rangeHeader.substring("bytes=".length()), total);
			if (bounds != null) {
				int start = (int) bounds[0];
				int end = (int) bounds[1];
				byte[] slice = Arrays.copyOfRange(bytes, start, end + 1);
				return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
						.cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic())
						.header(HttpHeaders.ACCEPT_RANGES, "bytes")
						.header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + total)
						.contentLength(slice.length)
						.contentType(contentType)
						.body(slice);
			}
			return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
					.header(HttpHeaders.CONTENT_RANGE, "bytes */" + total)
					.build();
		}
		return ResponseEntity.ok()
				.cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic())
				.header(HttpHeaders.ACCEPT_RANGES, "bytes")
				.contentLength(bytes.length)
				.contentType(contentType)
				.body(bytes);
	}

	private static long[] parseRange(String spec, long total) {
		int comma = spec.indexOf(',');
		String single = comma > 0 ? spec.substring(0, comma).trim() : spec.trim();
		int dash = single.indexOf('-');
		if (dash < 0) {
			return null;
		}
		String startPart = single.substring(0, dash).trim();
		String endPart = single.substring(dash + 1).trim();
		try {
			long start;
			long end;
			if (startPart.isEmpty()) {
				long suffix = Long.parseLong(endPart);
				if (suffix <= 0) return null;
				start = Math.max(0, total - suffix);
				end = total - 1;
			} else {
				start = Long.parseLong(startPart);
				end = endPart.isEmpty() ? total - 1 : Math.min(total - 1, Long.parseLong(endPart));
			}
			if (start < 0 || start >= total || end < start) {
				return null;
			}
			return new long[]{start, end};
		} catch (NumberFormatException ex) {
			return null;
		}
	}

	private static MediaType detectMediaType(String key) {
		String lower = key.toLowerCase(Locale.ROOT);
		if (lower.endsWith(".mp4")) {
			return MediaType.parseMediaType("video/mp4");
		}
		if (lower.endsWith(".webm")) {
			return MediaType.parseMediaType("video/webm");
		}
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
