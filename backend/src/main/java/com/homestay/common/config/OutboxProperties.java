package com.homestay.common.config;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.outbox")
public class OutboxProperties {

	private long pollMs = 5000L;
	private int batchSize = 20;
	private int maxRetries = 5;

	@PostConstruct
	void validate() {
		if (pollMs <= 0 || batchSize <= 0 || maxRetries <= 0) {
			throw new IllegalStateException("All app.outbox numeric settings must be > 0");
		}
	}

	public long getPollMs() {
		return pollMs;
	}

	public void setPollMs(long pollMs) {
		this.pollMs = pollMs;
	}

	public int getBatchSize() {
		return batchSize;
	}

	public void setBatchSize(int batchSize) {
		this.batchSize = batchSize;
	}

	public int getMaxRetries() {
		return maxRetries;
	}

	public void setMaxRetries(int maxRetries) {
		this.maxRetries = maxRetries;
	}
}
