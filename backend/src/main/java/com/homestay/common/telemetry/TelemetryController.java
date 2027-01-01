package com.homestay.common.telemetry;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.validation.Valid;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Accepts sanitized Core Web Vitals & guest booking funnel telemetry without collecting PII.
 */
@RestController
@RequestMapping("/api/v1/telemetry")
public class TelemetryController {

	private static final Logger log = LoggerFactory.getLogger(TelemetryController.class);
	private final MeterRegistry meterRegistry;

	public TelemetryController() {
		this(Optional.empty());
	}

	@Autowired
	public TelemetryController(Optional<MeterRegistry> meterRegistry) {
		this.meterRegistry = meterRegistry.orElse(null);
	}

	@PostMapping("/web-vitals")
	public ResponseEntity<Void> recordWebVital(@Valid @RequestBody TelemetryEventRequest request) {
		String sanitizedRoute = sanitizeRoute(request.route());
		String device = request.deviceType() != null ? request.deviceType() : "desktop";
		if (meterRegistry != null) {
			if (request.metricName().startsWith("FUNNEL_")) {
				Counter.builder("homestay.guest.funnel")
						.tag("step", request.metricName())
						.tag("device", device)
						.register(meterRegistry)
						.increment();
			}
			else {
				DistributionSummary.builder("homestay.guest.webvitals")
						.tag("metric", request.metricName())
						.tag("device", device)
						.register(meterRegistry)
						.record(request.value());
			}
		}
		log.debug("WEB_VITAL metric={} value={} route={} device={}",
				request.metricName(), request.value(), sanitizedRoute, device);
		return ResponseEntity.accepted().build();
	}

	static String sanitizeRoute(String raw) {
		String trimmed = raw != null ? raw.trim() : "/";
		int q = trimmed.indexOf('?');
		if (q >= 0) {
			trimmed = trimmed.substring(0, q);
		}
		return trimmed.length() > 120 ? trimmed.substring(0, 120) : trimmed;
	}
}
