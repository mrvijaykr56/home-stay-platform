package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "properties")
public class PropertyEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "owner_id", nullable = false)
	private UUID ownerId;

	@Column(name = "name", nullable = false, length = 150)
	private String name;

	@Column(name = "slug", nullable = false, unique = true, length = 160)
	private String slug;

	@Column(name = "city", nullable = false, length = 80)
	private String city;

	@Column(name = "state", nullable = false, length = 80)
	private String state;

	@Column(name = "address", nullable = false, columnDefinition = "TEXT")
	private String address;

	@Column(name = "latitude", precision = 9, scale = 6)
	private BigDecimal latitude;

	@Column(name = "longitude", precision = 9, scale = 6)
	private BigDecimal longitude;

	@Column(name = "gst_registered", nullable = false)
	private boolean gstRegistered = false;

	@Column(name = "gstin", length = 20)
	private String gstin;

	@Column(name = "commission_pct", nullable = false, precision = 5, scale = 2)
	private BigDecimal commissionPct = new BigDecimal("25.00");

	@Column(name = "security_deposit_default", nullable = false, precision = 10, scale = 2)
	private BigDecimal securityDepositDefault = BigDecimal.ZERO.setScale(2);

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "amenities", nullable = false, columnDefinition = "jsonb")
	private List<String> amenities = new ArrayList<>();

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "policies", nullable = false, columnDefinition = "jsonb")
	private Map<String, Object> policies = new HashMap<>();

	@Column(name = "is_published", nullable = false)
	private boolean published = false;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@PrePersist
	void onCreate() {
		if (createdAt == null) {
			createdAt = Instant.now();
		}
		if (amenities == null) {
			amenities = new ArrayList<>();
		}
		if (policies == null) {
			policies = new HashMap<>();
		}
	}

	public UUID getId() {
		return id;
	}

	public void setId(UUID id) {
		this.id = id;
	}

	public UUID getOwnerId() {
		return ownerId;
	}

	public void setOwnerId(UUID ownerId) {
		this.ownerId = ownerId;
	}

	public String getName() {
		return name;
	}

	public void setName(String name) {
		this.name = name;
	}

	public String getSlug() {
		return slug;
	}

	public void setSlug(String slug) {
		this.slug = slug;
	}

	public String getCity() {
		return city;
	}

	public void setCity(String city) {
		this.city = city;
	}

	public String getState() {
		return state;
	}

	public void setState(String state) {
		this.state = state;
	}

	public String getAddress() {
		return address;
	}

	public void setAddress(String address) {
		this.address = address;
	}

	public BigDecimal getLatitude() {
		return latitude;
	}

	public void setLatitude(BigDecimal latitude) {
		this.latitude = latitude;
	}

	public BigDecimal getLongitude() {
		return longitude;
	}

	public void setLongitude(BigDecimal longitude) {
		this.longitude = longitude;
	}

	public boolean isGstRegistered() {
		return gstRegistered;
	}

	public void setGstRegistered(boolean gstRegistered) {
		this.gstRegistered = gstRegistered;
	}

	public String getGstin() {
		return gstin;
	}

	public void setGstin(String gstin) {
		this.gstin = gstin;
	}

	public BigDecimal getCommissionPct() {
		return commissionPct;
	}

	public void setCommissionPct(BigDecimal commissionPct) {
		this.commissionPct = commissionPct;
	}

	public BigDecimal getSecurityDepositDefault() {
		return securityDepositDefault;
	}

	public void setSecurityDepositDefault(BigDecimal securityDepositDefault) {
		this.securityDepositDefault = securityDepositDefault;
	}

	public List<String> getAmenities() {
		return amenities;
	}

	public void setAmenities(List<String> amenities) {
		this.amenities = amenities;
	}

	public Map<String, Object> getPolicies() {
		return policies;
	}

	public void setPolicies(Map<String, Object> policies) {
		this.policies = policies;
	}

	public boolean isPublished() {
		return published;
	}

	public void setPublished(boolean published) {
		this.published = published;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}
}
