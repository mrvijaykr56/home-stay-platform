package com.homestay.common.config;

import jakarta.annotation.PostConstruct;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.auth")
public class AuthProperties {

	private String jwtSecret;
	private long accessTtlMinutes = 15;
	private long refreshTtlDays = 30;
	private boolean cookieSecure = true;

	@PostConstruct
	void validate() {
		if (jwtSecret == null || jwtSecret.getBytes(StandardCharsets.UTF_8).length < 32) {
			throw new IllegalStateException("app.auth.jwt-secret (JWT_SECRET) must be at least 32 bytes long");
		}
		if (accessTtlMinutes <= 0 || refreshTtlDays <= 0) {
			throw new IllegalStateException("app.auth TTL settings must be > 0");
		}
	}

	public String getJwtSecret() {
		return jwtSecret;
	}

	public void setJwtSecret(String jwtSecret) {
		this.jwtSecret = jwtSecret;
	}

	public long getAccessTtlMinutes() {
		return accessTtlMinutes;
	}

	public void setAccessTtlMinutes(long accessTtlMinutes) {
		this.accessTtlMinutes = accessTtlMinutes;
	}

	public long getRefreshTtlDays() {
		return refreshTtlDays;
	}

	public void setRefreshTtlDays(long refreshTtlDays) {
		this.refreshTtlDays = refreshTtlDays;
	}

	public boolean isCookieSecure() {
		return cookieSecure;
	}

	public void setCookieSecure(boolean cookieSecure) {
		this.cookieSecure = cookieSecure;
	}
}
