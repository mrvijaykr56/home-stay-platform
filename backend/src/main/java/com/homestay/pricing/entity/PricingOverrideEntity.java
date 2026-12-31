package com.homestay.pricing.entity;

import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.persistence.PostgreSqlDateRangeUserType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;
import org.hibernate.annotations.Type;

@Entity
@Table(name = "pricing_overrides")
public class PricingOverrideEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "unit_id", nullable = false)
	private UUID unitId;

	@Type(PostgreSqlDateRangeUserType.class)
	@Column(name = "override_dates", nullable = false, columnDefinition = "daterange")
	private LocalDateRange overrideDates;

	@Column(name = "nightly_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal nightlyPrice;

	@Column(name = "min_nights", nullable = false)
	private int minNights = 1;

	@Column(name = "label", length = 80)
	private String label;

	public UUID getId() {
		return id;
	}

	public void setId(UUID id) {
		this.id = id;
	}

	public UUID getUnitId() {
		return unitId;
	}

	public void setUnitId(UUID unitId) {
		this.unitId = unitId;
	}

	public LocalDateRange getOverrideDates() {
		return overrideDates;
	}

	public void setOverrideDates(LocalDateRange overrideDates) {
		this.overrideDates = overrideDates;
	}

	public BigDecimal getNightlyPrice() {
		return nightlyPrice;
	}

	public void setNightlyPrice(BigDecimal nightlyPrice) {
		this.nightlyPrice = nightlyPrice;
	}

	public int getMinNights() {
		return minNights;
	}

	public void setMinNights(int minNights) {
		this.minNights = minNights;
	}

	public String getLabel() {
		return label;
	}

	public void setLabel(String label) {
		this.label = label;
	}
}
