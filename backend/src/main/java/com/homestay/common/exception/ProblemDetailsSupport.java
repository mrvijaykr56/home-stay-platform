package com.homestay.common.exception;

import java.net.URI;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/**
 * Shared RFC 7807 ProblemDetail factory so Spring MVC exception handlers and security entry points
 * emit a consistent application/problem+json payload.
 */
public final class ProblemDetailsSupport {

	private ProblemDetailsSupport() {
	}

	public static ProblemDetail create(
			HttpStatus status,
			String code,
			String message,
			String path,
			Map<String, String> fieldErrors) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, message);
		problem.setTitle(status.getReasonPhrase());
		String safeCode = (code == null || code.isBlank()) ? "ERROR" : code;
		problem.setType(URI.create("urn:homestay:error:" + safeCode.toLowerCase(Locale.ROOT).replace('_', '-')));
		if (path != null && !path.isBlank()) {
			problem.setInstance(safeUri(path));
		}
		Map<String, String> errors = (fieldErrors == null || fieldErrors.isEmpty())
				? Map.of()
				: Map.copyOf(fieldErrors);
		problem.setProperty("timestamp", Instant.now().toString());
		problem.setProperty("code", safeCode);
		problem.setProperty("message", message);
		problem.setProperty("path", path);
		problem.setProperty("fieldErrors", errors);
		return problem;
	}

	public static Map<String, Object> toFlatMap(ProblemDetail problem) {
		Map<String, Object> body = new LinkedHashMap<>();
		if (problem.getType() != null) {
			body.put("type", problem.getType().toString());
		}
		body.put("title", problem.getTitle());
		body.put("status", problem.getStatus());
		body.put("detail", problem.getDetail());
		if (problem.getInstance() != null) {
			body.put("instance", problem.getInstance().toString());
		}
		if (problem.getProperties() != null) {
			body.putAll(problem.getProperties());
		}
		return body;
	}

	private static URI safeUri(String rawPath) {
		try {
			return URI.create(rawPath);
		}
		catch (IllegalArgumentException ex) {
			return URI.create("/");
		}
	}
}
