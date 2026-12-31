package com.homestay.booking.entity;

import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.persistence.PostgreSqlDateRangeUserType;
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
import org.hibernate.annotations.Type;
import com.homestay.booking.enums.BlockType;

@Entity
@Table(name = "availability_blocks")
public class AvailabilityBlockEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "unit_id", nullable = false)
	private UUID unitId;

	@Type(PostgreSqlDateRangeUserType.class)
	@Column(name = "stay_dates", nullable = false, columnDefinition = "daterange")
	private LocalDateRange stayDates;

	@Enumerated(EnumType.STRING)
	@Column(name = "block_type", nullable = false, length = 20)
	private BlockType blockType;

	@Column(name = "booking_id")
	private UUID bookingId;

	@Column(name = "reason", length = 200)
	private String reason;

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

	public UUID getUnitId() {
		return unitId;
	}

	public void setUnitId(UUID unitId) {
		this.unitId = unitId;
	}

	public LocalDateRange getStayDates() {
		return stayDates;
	}

	public void setStayDates(LocalDateRange stayDates) {
		this.stayDates = stayDates;
	}

	public BlockType getBlockType() {
		return blockType;
	}

	public void setBlockType(BlockType blockType) {
		this.blockType = blockType;
	}

	public UUID getBookingId() {
		return bookingId;
	}

	public void setBookingId(UUID bookingId) {
		this.bookingId = bookingId;
	}

	public String getReason() {
		return reason;
	}

	public void setReason(String reason) {
		this.reason = reason;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}
}
