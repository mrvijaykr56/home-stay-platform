package com.homestay.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.payments")
public class PaymentsProperties {

	private boolean onlineEnabled = true;

	public boolean isOnlineEnabled() {
		return onlineEnabled;
	}

	public void setOnlineEnabled(boolean onlineEnabled) {
		this.onlineEnabled = onlineEnabled;
	}
}
