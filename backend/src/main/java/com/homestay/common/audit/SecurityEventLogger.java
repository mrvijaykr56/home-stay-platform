package com.homestay.common.audit;

import java.time.Instant;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Structured, PII-masked security event logger for OWASP A09:2025 Security Logging &amp; Alerting.
 */
@Component
public class SecurityEventLogger {

	private static final Logger log = LoggerFactory.getLogger(SecurityEventLogger.class);
	private static final int MAX_FIELD_LEN = 200;

	public void logEvent(String eventType, String path, String actor, String detail) {
		log.warn("SECURITY_EVENT event={} path={} actor={} detail={} timestamp={}",
				sanitize(eventType),
				sanitize(path),
				sanitize(actor),
				sanitize(detail),
				Instant.now());
	}

	public static String maskPhone(String phone) {
		if (phone == null || phone.isBlank()) {
			return "unknown";
		}
		String trimmed = phone.trim();
		if (trimmed.length() <= 4) {
			return "***";
		}
		return "***" + trimmed.substring(trimmed.length() - 4);
	}

	public static String maskEmail(String email) {
		if (email == null || email.isBlank()) {
			return "unknown";
		}
		String trimmed = email.trim().toLowerCase(Locale.ROOT);
		int at = trimmed.indexOf('@');
		if (at <= 1) {
			return at > 0 ? "***" + trimmed.substring(at) : "***";
		}
		return trimmed.charAt(0) + "***" + trimmed.substring(at);
	}

	static String sanitize(String value) {
		if (value == null) {
			return "";
		}
		String cleaned = value.replace('\r', '_').replace('\n', '_').replace('\t', '_');
		return cleaned.length() > MAX_FIELD_LEN ? cleaned.substring(0, MAX_FIELD_LEN) : cleaned;
	}
}
