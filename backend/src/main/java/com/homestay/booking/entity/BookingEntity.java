package com.homestay.booking.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;

@Entity
@Table(name = "bookings")
public class BookingEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "booking_code", nullable = false, unique = true, length = 20)
	private String bookingCode;

	@Column(name = "idempotency_key", unique = true, length = 80)
	private String idempotencyKey;

	@Column(name = "property_id", nullable = false)
	private UUID propertyId;

	@Column(name = "unit_id", nullable = false)
	private UUID unitId;

	@Column(name = "guest_id", nullable = false)
	private UUID guestId;

	@Column(name = "meal_plan_id")
	private UUID mealPlanId;

	@Column(name = "coupon_id")
	private UUID couponId;

	@Column(name = "check_in", nullable = false)
	private LocalDate checkIn;

	@Column(name = "check_out", nullable = false)
	private LocalDate checkOut;

	@Column(name = "adults", nullable = false)
	private int adults;

	@Column(name = "children", nullable = false)
	private int children = 0;

	@Column(name = "pets", nullable = false)
	private int pets = 0;

	@Column(name = "veg_adults", nullable = false)
	private int vegAdults = 0;

	@Column(name = "non_veg_adults", nullable = false)
	private int nonVegAdults = 0;

	@Column(name = "jain_adults", nullable = false)
	private int jainAdults = 0;

	@Column(name = "guest_state", length = 80)
	private String guestState;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private BookingStatus status;

	@Enumerated(EnumType.STRING)
	@Column(name = "source", nullable = false, length = 20)
	private BookingSource source = BookingSource.DIRECT;

	@Column(name = "hold_ttl_minutes", nullable = false)
	private int holdTtlMinutes = 10;

	@Column(name = "base_tariff", nullable = false, precision = 10, scale = 2)
	private BigDecimal baseTariff;

	@Column(name = "extra_guest_total", nullable = false, precision = 10, scale = 2)
	private BigDecimal extraGuestTotal = BigDecimal.ZERO.setScale(2);

	@Column(name = "meal_total", nullable = false, precision = 10, scale = 2)
	private BigDecimal mealTotal = BigDecimal.ZERO.setScale(2);

	@Column(name = "discount_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal discountAmount = BigDecimal.ZERO.setScale(2);

	@Column(name = "cgst_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal cgstAmount = BigDecimal.ZERO.setScale(2);

	@Column(name = "sgst_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal sgstAmount = BigDecimal.ZERO.setScale(2);

	@Column(name = "igst_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal igstAmount = BigDecimal.ZERO.setScale(2);

	@Column(name = "gst_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal gstAmount;

	@Column(name = "security_deposit", nullable = false, precision = 10, scale = 2)
	private BigDecimal securityDeposit = BigDecimal.ZERO.setScale(2);

	@Column(name = "total_payable", nullable = false, precision = 10, scale = 2)
	private BigDecimal totalPayable;

	@Column(name = "razorpay_order_id", length = 80)
	private String razorpayOrderId;

	@Column(name = "razorpay_payment_id", unique = true, length = 80)
	private String razorpayPaymentId;

	@Column(name = "razorpay_payment_link_id", length = 80)
	private String razorpayPaymentLinkId;

	@Column(name = "payment_link_url", columnDefinition = "TEXT")
	private String paymentLinkUrl;

	@Column(name = "offline_payment_reference", length = 120)
	private String offlinePaymentReference;

	@Column(name = "offline_confirmed_by")
	private UUID offlineConfirmedBy;

	@Column(name = "offline_confirmed_at")
	private Instant offlineConfirmedAt;

	@Column(name = "expires_at")
	private Instant expiresAt;

	@Version
	@Column(name = "version", nullable = false)
	private Long version = 0L;

	@Column(name = "checkout_linen_count")
	private Integer checkoutLinenCount;

	@Column(name = "checkout_damage_reported", nullable = false)
	private boolean checkoutDamageReported = false;

	@Column(name = "checkout_damage_notes", columnDefinition = "TEXT")
	private String checkoutDamageNotes;

	@Column(name = "checked_out_at")
	private Instant checkedOutAt;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	@PrePersist
	public void onCreate() {
		Instant now = Instant.now();
		if (createdAt == null) {
			createdAt = now;
		}
		if (updatedAt == null) {
			updatedAt = now;
		}
	}

	@PreUpdate
	public void onUpdate() {
		updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public void setId(UUID id) {
		this.id = id;
	}

	public String getBookingCode() {
		return bookingCode;
	}

	public void setBookingCode(String bookingCode) {
		this.bookingCode = bookingCode;
	}

	public String getIdempotencyKey() {
		return idempotencyKey;
	}

	public void setIdempotencyKey(String idempotencyKey) {
		this.idempotencyKey = idempotencyKey;
	}

	public UUID getPropertyId() {
		return propertyId;
	}

	public void setPropertyId(UUID propertyId) {
		this.propertyId = propertyId;
	}

	public UUID getUnitId() {
		return unitId;
	}

	public void setUnitId(UUID unitId) {
		this.unitId = unitId;
	}

	public UUID getGuestId() {
		return guestId;
	}

	public void setGuestId(UUID guestId) {
		this.guestId = guestId;
	}

	public UUID getMealPlanId() {
		return mealPlanId;
	}

	public void setMealPlanId(UUID mealPlanId) {
		this.mealPlanId = mealPlanId;
	}

	public UUID getCouponId() {
		return couponId;
	}

	public void setCouponId(UUID couponId) {
		this.couponId = couponId;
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

	public int getPets() {
		return pets;
	}

	public void setPets(int pets) {
		this.pets = pets;
	}

	public BookingStatus getStatus() {
		return status;
	}

	public void setStatus(BookingStatus status) {
		this.status = status;
	}

	public BookingSource getSource() {
		return source;
	}

	public void setSource(BookingSource source) {
		this.source = source;
	}

	public int getHoldTtlMinutes() {
		return holdTtlMinutes;
	}

	public void setHoldTtlMinutes(int holdTtlMinutes) {
		this.holdTtlMinutes = holdTtlMinutes;
	}

	public BigDecimal getBaseTariff() {
		return baseTariff;
	}

	public void setBaseTariff(BigDecimal baseTariff) {
		this.baseTariff = baseTariff;
	}

	public BigDecimal getExtraGuestTotal() {
		return extraGuestTotal;
	}

	public void setExtraGuestTotal(BigDecimal extraGuestTotal) {
		this.extraGuestTotal = extraGuestTotal;
	}

	public BigDecimal getMealTotal() {
		return mealTotal;
	}

	public void setMealTotal(BigDecimal mealTotal) {
		this.mealTotal = mealTotal;
	}

	public BigDecimal getDiscountAmount() {
		return discountAmount;
	}

	public void setDiscountAmount(BigDecimal discountAmount) {
		this.discountAmount = discountAmount;
	}

	public BigDecimal getCgstAmount() {
		return cgstAmount;
	}

	public void setCgstAmount(BigDecimal cgstAmount) {
		this.cgstAmount = cgstAmount;
	}

	public BigDecimal getSgstAmount() {
		return sgstAmount;
	}

	public void setSgstAmount(BigDecimal sgstAmount) {
		this.sgstAmount = sgstAmount;
	}

	public BigDecimal getIgstAmount() {
		return igstAmount;
	}

	public void setIgstAmount(BigDecimal igstAmount) {
		this.igstAmount = igstAmount;
	}

	public BigDecimal getGstAmount() {
		return gstAmount;
	}

	public void setGstAmount(BigDecimal gstAmount) {
		this.gstAmount = gstAmount;
	}

	public BigDecimal getSecurityDeposit() {
		return securityDeposit;
	}

	public void setSecurityDeposit(BigDecimal securityDeposit) {
		this.securityDeposit = securityDeposit;
	}

	public BigDecimal getTotalPayable() {
		return totalPayable;
	}

	public void setTotalPayable(BigDecimal totalPayable) {
		this.totalPayable = totalPayable;
	}

	public String getRazorpayOrderId() {
		return razorpayOrderId;
	}

	public void setRazorpayOrderId(String razorpayOrderId) {
		this.razorpayOrderId = razorpayOrderId;
	}

	public String getRazorpayPaymentId() {
		return razorpayPaymentId;
	}

	public void setRazorpayPaymentId(String razorpayPaymentId) {
		this.razorpayPaymentId = razorpayPaymentId;
	}

	public String getPaymentLinkUrl() {
		return paymentLinkUrl;
	}

	public void setPaymentLinkUrl(String paymentLinkUrl) {
		this.paymentLinkUrl = paymentLinkUrl;
	}

	public Instant getExpiresAt() {
		return expiresAt;
	}

	public void setExpiresAt(Instant expiresAt) {
		this.expiresAt = expiresAt;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

	public void setUpdatedAt(Instant updatedAt) {
		this.updatedAt = updatedAt;
	}

	public int getVegAdults() {
		return vegAdults;
	}

	public void setVegAdults(int vegAdults) {
		this.vegAdults = vegAdults;
	}

	public int getNonVegAdults() {
		return nonVegAdults;
	}

	public void setNonVegAdults(int nonVegAdults) {
		this.nonVegAdults = nonVegAdults;
	}

	public int getJainAdults() {
		return jainAdults;
	}

	public void setJainAdults(int jainAdults) {
		this.jainAdults = jainAdults;
	}

	public String getGuestState() {
		return guestState;
	}

	public void setGuestState(String guestState) {
		this.guestState = guestState;
	}

	public String getRazorpayPaymentLinkId() {
		return razorpayPaymentLinkId;
	}

	public void setRazorpayPaymentLinkId(String razorpayPaymentLinkId) {
		this.razorpayPaymentLinkId = razorpayPaymentLinkId;
	}

	public Long getVersion() {
		return version;
	}

	public void setVersion(Long version) {
		this.version = version;
	}

	public Integer getCheckoutLinenCount() {
		return checkoutLinenCount;
	}

	public void setCheckoutLinenCount(Integer checkoutLinenCount) {
		this.checkoutLinenCount = checkoutLinenCount;
	}

	public boolean isCheckoutDamageReported() {
		return checkoutDamageReported;
	}

	public void setCheckoutDamageReported(boolean checkoutDamageReported) {
		this.checkoutDamageReported = checkoutDamageReported;
	}

	public String getCheckoutDamageNotes() {
		return checkoutDamageNotes;
	}

	public void setCheckoutDamageNotes(String checkoutDamageNotes) {
		this.checkoutDamageNotes = checkoutDamageNotes;
	}

	public Instant getCheckedOutAt() {
		return checkedOutAt;
	}

	public void setCheckedOutAt(Instant checkedOutAt) {
		this.checkedOutAt = checkedOutAt;
	}

	public String getOfflinePaymentReference() {
		return offlinePaymentReference;
	}

	public void setOfflinePaymentReference(String offlinePaymentReference) {
		this.offlinePaymentReference = offlinePaymentReference;
	}

	public UUID getOfflineConfirmedBy() {
		return offlineConfirmedBy;
	}

	public void setOfflineConfirmedBy(UUID offlineConfirmedBy) {
		this.offlineConfirmedBy = offlineConfirmedBy;
	}

	public Instant getOfflineConfirmedAt() {
		return offlineConfirmedAt;
	}

	public void setOfflineConfirmedAt(Instant offlineConfirmedAt) {
		this.offlineConfirmedAt = offlineConfirmedAt;
	}
}
