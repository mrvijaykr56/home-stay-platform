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
import com.homestay.finance.enums.InvoiceType;

@Entity
@Table(name = "invoices")
public class InvoiceEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "booking_id", nullable = false)
	private UUID bookingId;

	@Column(name = "invoice_number", nullable = false, unique = true, length = 40)
	private String invoiceNumber;

	@Enumerated(EnumType.STRING)
	@Column(name = "invoice_type", nullable = false, length = 30)
	private InvoiceType invoiceType;

	@Column(name = "financial_year", nullable = false, length = 10)
	private String financialYear;

	@Column(name = "taxable_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal taxableAmount;

	@Column(name = "gst_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal gstAmount;

	@Column(name = "total_amount", nullable = false, precision = 10, scale = 2)
	private BigDecimal totalAmount;

	@Column(name = "pdf_r2_key", columnDefinition = "TEXT")
	private String pdfR2Key;

	@Column(name = "issued_at", nullable = false, updatable = false)
	private Instant issuedAt;

	@PrePersist
	void onCreate() {
		if (issuedAt == null) {
			issuedAt = Instant.now();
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

	public String getInvoiceNumber() {
		return invoiceNumber;
	}

	public void setInvoiceNumber(String invoiceNumber) {
		this.invoiceNumber = invoiceNumber;
	}

	public InvoiceType getInvoiceType() {
		return invoiceType;
	}

	public void setInvoiceType(InvoiceType invoiceType) {
		this.invoiceType = invoiceType;
	}

	public String getFinancialYear() {
		return financialYear;
	}

	public void setFinancialYear(String financialYear) {
		this.financialYear = financialYear;
	}

	public BigDecimal getTaxableAmount() {
		return taxableAmount;
	}

	public void setTaxableAmount(BigDecimal taxableAmount) {
		this.taxableAmount = taxableAmount;
	}

	public BigDecimal getGstAmount() {
		return gstAmount;
	}

	public void setGstAmount(BigDecimal gstAmount) {
		this.gstAmount = gstAmount;
	}

	public BigDecimal getTotalAmount() {
		return totalAmount;
	}

	public void setTotalAmount(BigDecimal totalAmount) {
		this.totalAmount = totalAmount;
	}

	public String getPdfR2Key() {
		return pdfR2Key;
	}

	public void setPdfR2Key(String pdfR2Key) {
		this.pdfR2Key = pdfR2Key;
	}

	public Instant getIssuedAt() {
		return issuedAt;
	}

	public void setIssuedAt(Instant issuedAt) {
		this.issuedAt = issuedAt;
	}
}
