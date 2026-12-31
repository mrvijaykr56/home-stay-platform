package com.homestay.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.notification")
public class NotificationProperties {

	private String whatsappApiUrl = "";
	private String whatsappApiToken = "";
	private String emailFrom = "reservations@havenandhearth.local";

	public String getWhatsappApiUrl() {
		return whatsappApiUrl;
	}

	public void setWhatsappApiUrl(String whatsappApiUrl) {
		this.whatsappApiUrl = whatsappApiUrl;
	}

	public String getWhatsappApiToken() {
		return whatsappApiToken;
	}

	public void setWhatsappApiToken(String whatsappApiToken) {
		this.whatsappApiToken = whatsappApiToken;
	}

	public String getEmailFrom() {
		return emailFrom;
	}

	public void setEmailFrom(String emailFrom) {
		this.emailFrom = emailFrom;
	}
}
