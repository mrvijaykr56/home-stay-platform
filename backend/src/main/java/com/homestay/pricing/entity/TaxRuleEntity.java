package com.homestay.pricing.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "tax_rules")
public class TaxRuleEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "min_nightly_tariff", nullable = false, precision = 10, scale = 2)
	private BigDecimal minNightlyTariff;

	@Column(name = "max_nightly_tariff", precision = 10, scale = 2)
	private BigDecimal maxNightlyTariff;

	@Column(name = "gst_pct", nullable = false, precision = 5, scale = 2)
	private BigDecimal gstPct;

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	@Column(name = "effective_to")
	private LocalDate effectiveTo;

	@Column(name = "description", nullable = false, length = 150)
	private String description;

	public UUID getId() {
		return id;
	}

	public void setId(UUID id) {
		this.id = id;
	}

	public BigDecimal getMinNightlyTariff() {
		return minNightlyTariff;
	}

	public void setMinNightlyTariff(BigDecimal minNightlyTariff) {
		this.minNightlyTariff = minNightlyTariff;
	}

	public BigDecimal getMaxNightlyTariff() {
		return maxNightlyTariff;
	}

	public void setMaxNightlyTariff(BigDecimal maxNightlyTariff) {
		this.maxNightlyTariff = maxNightlyTariff;
	}

	public BigDecimal getGstPct() {
		return gstPct;
	}

	public void setGstPct(BigDecimal gstPct) {
		this.gstPct = gstPct;
	}

	public LocalDate getEffectiveFrom() {
		return effectiveFrom;
	}

	public void setEffectiveFrom(LocalDate effectiveFrom) {
		this.effectiveFrom = effectiveFrom;
	}

	public LocalDate getEffectiveTo() {
		return effectiveTo;
	}

	public void setEffectiveTo(LocalDate effectiveTo) {
		this.effectiveTo = effectiveTo;
	}

	public String getDescription() {
		return description;
	}

	public void setDescription(String description) {
		this.description = description;
	}
}
