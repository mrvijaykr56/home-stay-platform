package com.homestay.common.telemetry;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record TelemetryEventRequest(
		@NotBlank
		@Pattern(
				regexp = "^(LCP|INP|CLS|TTFB|FCP|FUNNEL_SEARCH|FUNNEL_PDP|FUNNEL_HOLD|FUNNEL_CONFIRMED)$",
				message = "Unsupported telemetry metric name"
		)
		String metricName,

		@DecimalMin("0.0")
		@DecimalMax("600000.0")
		double value,

		@NotBlank
		@Size(max = 120)
		String route,

		@Pattern(regexp = "^(desktop|tablet|mobile)$")
		String deviceType
) {
}
