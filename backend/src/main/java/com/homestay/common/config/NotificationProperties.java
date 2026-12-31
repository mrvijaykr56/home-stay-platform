package com.homestay.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.notification")
public class NotificationProperties {

	private String whatsappApiUrl = "";
	private String whatsappApiToken = "";
	private String otpTemplateName = "";
	private String otpWebhookUrl = "";
	private String otpWebhookToken = "";
	private String emailFrom = "reservations@havenandhearth.local";
	private String emailApiUrl = "";
	private String emailApiKey = "";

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

	public String getOtpTemplateName() {
		return otpTemplateName;
	}

	public void setOtpTemplateName(String otpTemplateName) {
		this.otpTemplateName = otpTemplateName;
	}

	public String getOtpWebhookUrl() {
		return otpWebhookUrl;
	}

	public void setOtpWebhookUrl(String otpWebhookUrl) {
		this.otpWebhookUrl = otpWebhookUrl;
	}

	public String getOtpWebhookToken() {
		return otpWebhookToken;
	}

	public void setOtpWebhookToken(String otpWebhookToken) {
		this.otpWebhookToken = otpWebhookToken;
	}

	public String getEmailFrom() {
		return emailFrom;
	}

	public void setEmailFrom(String emailFrom) {
		this.emailFrom = emailFrom;
	}

	public String getEmailApiUrl() {
		return emailApiUrl;
	}

	public void setEmailApiUrl(String emailApiUrl) {
		this.emailApiUrl = emailApiUrl;
	}

	public String getEmailApiKey() {
		return emailApiKey;
	}

	public void setEmailApiKey(String emailApiKey) {
		this.emailApiKey = emailApiKey;
	}

	public boolean hasWhatsappConfigured() {
		return hasText(whatsappApiUrl) && hasText(whatsappApiToken);
	}

	public boolean hasOtpWebhookConfigured() {
		return hasText(otpWebhookUrl) && hasText(otpWebhookToken);
	}

	public boolean hasEmailApiConfigured() {
		return hasText(emailApiUrl) && hasText(emailApiKey);
	}

	private static boolean hasText(String value) {
		return value != null && !value.isBlank();
	}
}
