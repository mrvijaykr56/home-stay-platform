package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;
import com.homestay.catalog.enums.UnitType;

@Entity
@Table(name = "units")
public class UnitEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "property_id", nullable = false)
	private UUID propertyId;

	@Column(name = "parent_unit_id")
	private UUID parentUnitId;

	@Column(name = "name", nullable = false, length = 120)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(name = "unit_type", nullable = false, length = 20)
	private UnitType unitType;

	@Column(name = "base_guests", nullable = false)
	private int baseGuests;

	@Column(name = "max_guests", nullable = false)
	private int maxGuests;

	@Column(name = "weekday_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal weekdayPrice;

	@Column(name = "weekend_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal weekendPrice;

	@Column(name = "extra_guest_price", nullable = false, precision = 10, scale = 2)
	private BigDecimal extraGuestPrice = BigDecimal.ZERO.setScale(2);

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

	public UUID getParentUnitId() {
		return parentUnitId;
	}

	public void setParentUnitId(UUID parentUnitId) {
		this.parentUnitId = parentUnitId;
	}

	public String getName() {
		return name;
	}

	public void setName(String name) {
		this.name = name;
	}

	public UnitType getUnitType() {
		return unitType;
	}

	public void setUnitType(UnitType unitType) {
		this.unitType = unitType;
	}

	public int getBaseGuests() {
		return baseGuests;
	}

	public void setBaseGuests(int baseGuests) {
		this.baseGuests = baseGuests;
	}

	public int getMaxGuests() {
		return maxGuests;
	}

	public void setMaxGuests(int maxGuests) {
		this.maxGuests = maxGuests;
	}

	public BigDecimal getWeekdayPrice() {
		return weekdayPrice;
	}

	public void setWeekdayPrice(BigDecimal weekdayPrice) {
		this.weekdayPrice = weekdayPrice;
	}

	public BigDecimal getWeekendPrice() {
		return weekendPrice;
	}

	public void setWeekendPrice(BigDecimal weekendPrice) {
		this.weekendPrice = weekendPrice;
	}

	public BigDecimal getExtraGuestPrice() {
		return extraGuestPrice;
	}

	public void setExtraGuestPrice(BigDecimal extraGuestPrice) {
		this.extraGuestPrice = extraGuestPrice;
	}

	public boolean isActive() {
		return active;
	}

	public void setActive(boolean active) {
		this.active = active;
	}
}
