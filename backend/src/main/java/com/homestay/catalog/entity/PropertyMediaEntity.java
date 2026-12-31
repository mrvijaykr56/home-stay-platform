package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import com.homestay.catalog.enums.PropertyMediaType;

@Entity
@Table(name = "property_media")
public class PropertyMediaEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "property_id", nullable = false)
	private UUID propertyId;

	@Column(name = "r2_key", nullable = false, columnDefinition = "TEXT")
	private String r2Key;

	@Column(name = "cdn_url", nullable = false, columnDefinition = "TEXT")
	private String cdnUrl;

	@Enumerated(EnumType.STRING)
	@Column(name = "media_type", nullable = false, length = 20)
	private PropertyMediaType mediaType = PropertyMediaType.IMAGE;

	@Column(name = "caption", length = 200)
	private String caption;

	@Column(name = "display_order", nullable = false)
	private int displayOrder = 0;

	@Column(name = "is_hero", nullable = false)
	private boolean hero = false;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@PrePersist
	void onCreate() {
		if (createdAt == null) {
			createdAt = Instant.now();
		}
	}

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

	public String getR2Key() {
		return r2Key;
	}

	public void setR2Key(String r2Key) {
		this.r2Key = r2Key;
	}

	public String getCdnUrl() {
		return cdnUrl;
	}

	public void setCdnUrl(String cdnUrl) {
		this.cdnUrl = cdnUrl;
	}

	public String getCaption() {
		return caption;
	}

	public void setCaption(String caption) {
		this.caption = caption;
	}

	public int getDisplayOrder() {
		return displayOrder;
	}

	public void setDisplayOrder(int displayOrder) {
		this.displayOrder = displayOrder;
	}

	public boolean isHero() {
		return hero;
	}

	public void setHero(boolean hero) {
		this.hero = hero;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}

	public PropertyMediaType getMediaType() {
		return mediaType != null ? mediaType : PropertyMediaType.IMAGE;
	}

	public void setMediaType(PropertyMediaType mediaType) {
		this.mediaType = mediaType != null ? mediaType : PropertyMediaType.IMAGE;
	}
}
