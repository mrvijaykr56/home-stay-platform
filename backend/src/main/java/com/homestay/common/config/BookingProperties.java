package com.homestay.common.config;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.booking")
public class BookingProperties {

	private int directHoldTtlMinutes = 10;
	private int minWhatsappHoldTtlMinutes = 60;
	private int maxWhatsappHoldTtlMinutes = 360;
	private long expirySweepMs = 120000L;

	@PostConstruct
	void validate() {
		if (directHoldTtlMinutes < 5 || directHoldTtlMinutes > 1440) {
			throw new IllegalStateException("app.booking.direct-hold-ttl-minutes must be between 5 and 1440");
		}
		if (minWhatsappHoldTtlMinutes < 5 || maxWhatsappHoldTtlMinutes > 1440
				|| minWhatsappHoldTtlMinutes > maxWhatsappHoldTtlMinutes) {
			throw new IllegalStateException("Invalid WhatsApp hold TTL bounds in app.booking");
		}
		if (expirySweepMs < 1000L) {
			throw new IllegalStateException("app.booking.expiry-sweep-ms must be >= 1000");
		}
	}

	public int getDirectHoldTtlMinutes() {
		return directHoldTtlMinutes;
	}

	public void setDirectHoldTtlMinutes(int directHoldTtlMinutes) {
		this.directHoldTtlMinutes = directHoldTtlMinutes;
	}

	public int getMinWhatsappHoldTtlMinutes() {
		return minWhatsappHoldTtlMinutes;
	}

	public void setMinWhatsappHoldTtlMinutes(int minWhatsappHoldTtlMinutes) {
		this.minWhatsappHoldTtlMinutes = minWhatsappHoldTtlMinutes;
	}

	public int getMaxWhatsappHoldTtlMinutes() {
		return maxWhatsappHoldTtlMinutes;
	}

	public void setMaxWhatsappHoldTtlMinutes(int maxWhatsappHoldTtlMinutes) {
		this.maxWhatsappHoldTtlMinutes = maxWhatsappHoldTtlMinutes;
	}

	public long getExpirySweepMs() {
		return expirySweepMs;
	}

	public void setExpirySweepMs(long expirySweepMs) {
		this.expirySweepMs = expirySweepMs;
	}
}
