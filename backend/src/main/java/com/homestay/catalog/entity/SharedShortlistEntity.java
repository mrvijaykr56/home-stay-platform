package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "shared_shortlists")
public class SharedShortlistEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "share_token", nullable = false, unique = true, length = 32)
	private String shareToken;

	@Column(name = "title", nullable = false, length = 120)
	private String title;

	@Column(name = "check_in")
	private LocalDate checkIn;

	@Column(name = "check_out")
	private LocalDate checkOut;

	@Column(name = "adults", nullable = false)
	private int adults = 2;

	@Column(name = "children", nullable = false)
	private int children = 0;

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "property_ids", nullable = false, columnDefinition = "jsonb")
	private List<String> propertyIds = new ArrayList<>();

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "votes", nullable = false, columnDefinition = "jsonb")
	private Map<String, Integer> votes = new HashMap<>();

	@Column(name = "created_by_user_id")
	private UUID createdByUserId;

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

	public String getShareToken() {
		return shareToken;
	}

	public void setShareToken(String shareToken) {
		this.shareToken = shareToken;
	}

	public String getTitle() {
		return title;
	}

	public void setTitle(String title) {
		this.title = title;
	}

	public LocalDate getCheckIn() {
		return checkIn;
	}

	public void setCheckIn(LocalDate checkIn) {
		this.checkIn = checkIn;
	}

	public LocalDate getCheckOut() {
		return checkOut;
	}

	public void setCheckOut(LocalDate checkOut) {
		this.checkOut = checkOut;
	}

	public int getAdults() {
		return adults;
	}

	public void setAdults(int adults) {
		this.adults = adults;
	}

	public int getChildren() {
		return children;
	}

	public void setChildren(int children) {
		this.children = children;
	}

	public List<String> getPropertyIds() {
		return propertyIds;
	}

	public void setPropertyIds(List<String> propertyIds) {
		this.propertyIds = propertyIds;
	}

	public Map<String, Integer> getVotes() {
		return votes;
	}

	public void setVotes(Map<String, Integer> votes) {
		this.votes = votes;
	}

	public UUID getCreatedByUserId() {
		return createdByUserId;
	}

	public void setCreatedByUserId(UUID createdByUserId) {
		this.createdByUserId = createdByUserId;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}
}
