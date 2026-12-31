package com.homestay.finance.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.enums.SettlementStatus;

@Entity
@Table(name = "payout_ledger")
public class PayoutLedgerEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "booking_id", nullable = false)
	private UUID bookingId;

	@Column(name = "owner_id", nullable = false)
	private UUID ownerId;

	@Enumerated(EnumType.STRING)
	@Column(name = "entry_type", nullable = false, length = 25)
	private LedgerEntryType entryType = LedgerEntryType.BOOKING;

	@Column(name = "gross_tariff", nullable = false, precision = 10, scale = 2)
	private BigDecimal grossTariff;

	@Column(name = "meal_revenue", nullable = false, precision = 10, scale = 2)
	private BigDecimal mealRevenue = BigDecimal.ZERO.setScale(2);

	@Column(name = "platform_commission", nullable = false, precision = 10, scale = 2)
	private BigDecimal platformCommission;

	@Column(name = "gst_on_commission", nullable = false, precision = 10, scale = 2)
	private BigDecimal gstOnCommission;

	@Column(name = "tcs_deducted", nullable = false, precision = 10, scale = 2)
	private BigDecimal tcsDeducted = BigDecimal.ZERO.setScale(2);

	@Column(name = "net_owner_payout", nullable = false, precision = 10, scale = 2)
	private BigDecimal netOwnerPayout;

	@Enumerated(EnumType.STRING)
	@Column(name = "settlement_status", nullable = false, length = 20)
	private SettlementStatus settlementStatus = SettlementStatus.PENDING;

	@Column(name = "settlement_reference", length = 100)
	private String settlementReference;

	@Column(name = "settled_at")
	private Instant settledAt;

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

	public UUID getOwnerId() {
		return ownerId;
	}

	public void setOwnerId(UUID ownerId) {
		this.ownerId = ownerId;
	}

	public LedgerEntryType getEntryType() {
		return entryType;
	}

	public void setEntryType(LedgerEntryType entryType) {
		this.entryType = entryType;
	}

	public BigDecimal getGrossTariff() {
		return grossTariff;
	}

	public void setGrossTariff(BigDecimal grossTariff) {
		this.grossTariff = grossTariff;
	}

	public BigDecimal getMealRevenue() {
		return mealRevenue;
	}

	public void setMealRevenue(BigDecimal mealRevenue) {
		this.mealRevenue = mealRevenue;
	}

	public BigDecimal getPlatformCommission() {
		return platformCommission;
	}

	public void setPlatformCommission(BigDecimal platformCommission) {
		this.platformCommission = platformCommission;
	}

	public BigDecimal getGstOnCommission() {
		return gstOnCommission;
	}

	public void setGstOnCommission(BigDecimal gstOnCommission) {
		this.gstOnCommission = gstOnCommission;
	}

	public BigDecimal getTcsDeducted() {
		return tcsDeducted;
	}

	public void setTcsDeducted(BigDecimal tcsDeducted) {
		this.tcsDeducted = tcsDeducted;
	}

	public BigDecimal getNetOwnerPayout() {
		return netOwnerPayout;
	}

	public void setNetOwnerPayout(BigDecimal netOwnerPayout) {
		this.netOwnerPayout = netOwnerPayout;
	}

	public SettlementStatus getSettlementStatus() {
		return settlementStatus;
	}

	public void setSettlementStatus(SettlementStatus settlementStatus) {
		this.settlementStatus = settlementStatus;
	}

	public String getSettlementReference() {
		return settlementReference;
	}

	public void setSettlementReference(String settlementReference) {
		this.settlementReference = settlementReference;
	}

	public Instant getSettledAt() {
		return settledAt;
	}

	public void setSettledAt(Instant settledAt) {
		this.settledAt = settledAt;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}
}
