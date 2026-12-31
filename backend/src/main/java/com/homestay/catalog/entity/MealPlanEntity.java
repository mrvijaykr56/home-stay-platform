package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "meal_plans")
public class MealPlanEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "property_id", nullable = false)
	private UUID propertyId;

	@Column(name = "name", nullable = false, length = 100)
	private String name;

	@Column(name = "veg_adult_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal vegAdultPrice = BigDecimal.ZERO.setScale(2);

	@Column(name = "non_veg_adult_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal nonVegAdultPrice = BigDecimal.ZERO.setScale(2);

	@Column(name = "jain_adult_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal jainAdultPrice = BigDecimal.ZERO.setScale(2);

	@Column(name = "child_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal childPrice = BigDecimal.ZERO.setScale(2);

	@Column(name = "is_active", nullable = false)
	private boolean active = true;

	public UUID getId() {
		return id;
	}

	public void setId(UUID id) {
		this.id = id;
	}

	public UUID getPropertyId() {
		return propertyId;
	}

	public void setPropertyId(UUID propertyId) {
		this.propertyId = propertyId;
	}

	public String getName() {
		return name;
	}

	public void setName(String name) {
		this.name = name;
	}

	public BigDecimal getVegAdultPrice() {
		return vegAdultPrice;
	}

	public void setVegAdultPrice(BigDecimal vegAdultPrice) {
		this.vegAdultPrice = vegAdultPrice;
	}

	public BigDecimal getNonVegAdultPrice() {
		return nonVegAdultPrice;
	}

	public void setNonVegAdultPrice(BigDecimal nonVegAdultPrice) {
		this.nonVegAdultPrice = nonVegAdultPrice;
	}

	public BigDecimal getJainAdultPrice() {
		return jainAdultPrice;
	}

	public void setJainAdultPrice(BigDecimal jainAdultPrice) {
		this.jainAdultPrice = jainAdultPrice;
	}

	public BigDecimal getChildPrice() {
		return childPrice;
	}

	public void setChildPrice(BigDecimal childPrice) {
		this.childPrice = childPrice;
	}

	public boolean isActive() {
		return active;
	}

	public void setActive(boolean active) {
		this.active = active;
	}
}
