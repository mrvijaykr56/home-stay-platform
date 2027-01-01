package com.homestay.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "property_reviews")
public class PropertyReviewEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "property_id", nullable = false)
	private UUID propertyId;

	@Column(name = "booking_id", unique = true)
	private UUID bookingId;

	@Column(name = "guest_id")
	private UUID guestId;

	@Column(name = "guest_display_name", nullable = false, length = 100)
	private String guestDisplayName;

	@Column(name = "overall_rating", nullable = false)
	private int overallRating;

	@Column(name = "caretaker_score", nullable = false)
	private int caretakerScore;

	@Column(name = "cleanliness_score", nullable = false)
	private int cleanlinessScore;

	@Column(name = "connectivity_score", nullable = false)
	private int connectivityScore;

	@Column(name = "warmth_score", nullable = false)
	private int warmthScore;

	@Column(name = "comment", nullable = false, length = 1200)
	private String comment;

	@Column(name = "stay_month", length = 20)
	private String stayMonth;

	@Column(name = "is_verified_stay", nullable = false)
	private boolean verifiedStay = true;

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

	public UUID getBookingId() {
		return bookingId;
	}

	public void setBookingId(UUID bookingId) {
		this.bookingId = bookingId;
	}

	public UUID getGuestId() {
		return guestId;
	}

	public void setGuestId(UUID guestId) {
		this.guestId = guestId;
	}

	public String getGuestDisplayName() {
		return guestDisplayName;
	}

	public void setGuestDisplayName(String guestDisplayName) {
		this.guestDisplayName = guestDisplayName;
	}

	public int getOverallRating() {
		return overallRating;
	}

	public void setOverallRating(int overallRating) {
		this.overallRating = overallRating;
	}

	public int getCaretakerScore() {
		return caretakerScore;
	}

	public void setCaretakerScore(int caretakerScore) {
		this.caretakerScore = caretakerScore;
	}

	public int getCleanlinessScore() {
		return cleanlinessScore;
	}

	public void setCleanlinessScore(int cleanlinessScore) {
		this.cleanlinessScore = cleanlinessScore;
	}

	public int getConnectivityScore() {
		return connectivityScore;
	}

	public void setConnectivityScore(int connectivityScore) {
		this.connectivityScore = connectivityScore;
	}

	public int getWarmthScore() {
		return warmthScore;
	}

	public void setWarmthScore(int warmthScore) {
		this.warmthScore = warmthScore;
	}

	public String getComment() {
		return comment;
	}

	public void setComment(String comment) {
		this.comment = comment;
	}

	public String getStayMonth() {
		return stayMonth;
	}

	public void setStayMonth(String stayMonth) {
		this.stayMonth = stayMonth;
	}

	public boolean isVerifiedStay() {
		return verifiedStay;
	}

	public void setVerifiedStay(boolean verifiedStay) {
		this.verifiedStay = verifiedStay;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}
}
