package com.homestay.ops.entity;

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
import com.homestay.ops.enums.GuestIdType;

@Entity
@Table(name = "guest_kyc")
public class GuestKycEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "booking_id", nullable = false)
	private UUID bookingId;

	@Column(name = "guest_name", nullable = false, length = 120)
	private String guestName;

	@Enumerated(EnumType.STRING)
	@Column(name = "id_type", nullable = false, length = 30)
	private GuestIdType idType;

	@Column(name = "is_foreign_national", nullable = false)
	private boolean foreignNational = false;

	@Column(name = "document_r2_key", nullable = false, columnDefinition = "TEXT")
	private String documentR2Key;

	@Column(name = "visa_number", length = 80)
	private String visaNumber;

	@Column(name = "visa_document_r2_key", columnDefinition = "TEXT")
	private String visaDocumentR2Key;

	@Column(name = "verified_by")
	private UUID verifiedBy;

	@Column(name = "verified_at")
	private Instant verifiedAt;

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

	public UUID getBookingId() {
		return bookingId;
	}

	public void setBookingId(UUID bookingId) {
		this.bookingId = bookingId;
	}

	public String getGuestName() {
		return guestName;
	}

	public void setGuestName(String guestName) {
		this.guestName = guestName;
	}

	public GuestIdType getIdType() {
		return idType;
	}

	public void setIdType(GuestIdType idType) {
		this.idType = idType;
	}

	public boolean isForeignNational() {
		return foreignNational;
	}

	public void setForeignNational(boolean foreignNational) {
		this.foreignNational = foreignNational;
	}

	public String getDocumentR2Key() {
		return documentR2Key;
	}

	public void setDocumentR2Key(String documentR2Key) {
		this.documentR2Key = documentR2Key;
	}

	public UUID getVerifiedBy() {
		return verifiedBy;
	}

	public void setVerifiedBy(UUID verifiedBy) {
		this.verifiedBy = verifiedBy;
	}

	public Instant getVerifiedAt() {
		return verifiedAt;
	}

	public void setVerifiedAt(Instant verifiedAt) {
		this.verifiedAt = verifiedAt;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}

	public String getVisaNumber() {
		return visaNumber;
	}

	public void setVisaNumber(String visaNumber) {
		this.visaNumber = visaNumber;
	}

	public String getVisaDocumentR2Key() {
		return visaDocumentR2Key;
	}

	public void setVisaDocumentR2Key(String visaDocumentR2Key) {
		this.visaDocumentR2Key = visaDocumentR2Key;
	}
}
