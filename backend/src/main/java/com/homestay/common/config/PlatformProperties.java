package com.homestay.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.platform")
public class PlatformProperties {

	private String legalName = "Haven & Hearth Hospitality Pvt. Ltd.";
	private String gstin = "27AABCH1234F1Z2";
	private String state = "Maharashtra";
	private String whatsappConciergeNumber = "919800000000";

	public String getLegalName() {
		return legalName;
	}

	public void setLegalName(String legalName) {
		this.legalName = legalName;
	}

	public String getGstin() {
		return gstin;
	}

	public void setGstin(String gstin) {
		this.gstin = gstin;
	}

	public String getState() {
		return state;
	}

	public void setState(String state) {
		this.state = state;
	}

	public String getWhatsappConciergeNumber() {
		return whatsappConciergeNumber;
	}

	public void setWhatsappConciergeNumber(String whatsappConciergeNumber) {
		this.whatsappConciergeNumber = whatsappConciergeNumber;
	}

	public String normalizedWhatsappDigits() {
		String digits = whatsappConciergeNumber == null
				? ""
				: whatsappConciergeNumber.replaceAll("\\D", "");
		return digits.isBlank() ? "919800000000" : digits;
	}
}
