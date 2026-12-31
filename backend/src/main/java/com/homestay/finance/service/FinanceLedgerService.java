package com.homestay.finance.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.storage.ObjectStorageAdapter;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.finance.dto.EcoLedgerBreakdown;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.repository.PayoutLedgerRepository;

@Service
public class FinanceLedgerService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private final EcoFinanceCalculator calculator;
	private final PayoutLedgerRepository payoutLedgerRepository;
	private final InvoiceRepository invoiceRepository;
	private final InvoicePdfGenerator pdfGenerator;
	private final ObjectStorageAdapter storageAdapter;

	public FinanceLedgerService(
			EcoFinanceCalculator calculator,
			PayoutLedgerRepository payoutLedgerRepository,
			InvoiceRepository invoiceRepository,
			InvoicePdfGenerator pdfGenerator,
			ObjectStorageAdapter storageAdapter) {
		this.calculator = calculator;
		this.payoutLedgerRepository = payoutLedgerRepository;
		this.invoiceRepository = invoiceRepository;
		this.pdfGenerator = pdfGenerator;
		this.storageAdapter = storageAdapter;
	}

	@Transactional
	public InvoiceEntity recordConfirmedBookingFinance(BookingEntity booking, PropertyEntity property) {
		EcoLedgerBreakdown eco = calculator.calculateForConfirmedBooking(booking, property);

		PayoutLedgerEntity ledger = new PayoutLedgerEntity();
		ledger.setBookingId(booking.getId());
		ledger.setOwnerId(property.getOwnerId());
		ledger.setEntryType(LedgerEntryType.BOOKING);
		ledger.setGrossTariff(eco.grossTariff());
		ledger.setMealRevenue(eco.mealRevenue());
		ledger.setPlatformCommission(eco.platformCommission());
		ledger.setGstOnCommission(eco.gstOnCommission());
		ledger.setTcsDeducted(eco.tcsDeducted());
		ledger.setNetOwnerPayout(eco.netOwnerPayout());
		ledger.setSettlementStatus(SettlementStatus.PENDING);
		payoutLedgerRepository.save(ledger);

		if (!property.isGstRegistered()) {
			BigDecimal taxable = eco.grossTariff().add(eco.mealRevenue()).setScale(2, RoundingMode.HALF_UP);
			BigDecimal gst = booking.getGstAmount().setScale(2, RoundingMode.HALF_UP);
			BigDecimal total = taxable.add(gst).setScale(2, RoundingMode.HALF_UP);
			InvoiceEntity guestInvoice = issueSequentialInvoice(
					booking, property, InvoiceType.GUEST_ACCOMMODATION, taxable, gst, total);

			if (eco.platformCommission().compareTo(BigDecimal.ZERO) > 0) {
				BigDecimal commTotal = eco.platformCommission().add(eco.gstOnCommission())
						.setScale(2, RoundingMode.HALF_UP);
				issueSequentialInvoice(
						booking, property, InvoiceType.OWNER_COMMISSION_B2B,
						eco.platformCommission(), eco.gstOnCommission(), commTotal);
			}
			return guestInvoice;
		}

		BigDecimal commTotal = eco.platformCommission().add(eco.gstOnCommission()).setScale(2, RoundingMode.HALF_UP);
		return issueSequentialInvoice(
				booking, property, InvoiceType.OWNER_COMMISSION_B2B,
				eco.platformCommission(), eco.gstOnCommission(), commTotal);
	}

	@Transactional
	public void recordCancellationRefundFinance(
			BookingEntity booking,
			PropertyEntity property,
			BigDecimal refundRatio,
			BigDecimal refundAmount) {
		EcoLedgerBreakdown original = loadOriginalSnapshotOrCalculate(booking, property);
		EcoLedgerBreakdown adjustment = calculator.calculateRefundAdjustment(original, refundRatio);

		// Strictly append-only: never UPDATE or DELETE historical BOOKING ledger rows
		PayoutLedgerEntity refundRow = new PayoutLedgerEntity();
		refundRow.setBookingId(booking.getId());
		refundRow.setOwnerId(property.getOwnerId());
		refundRow.setEntryType(LedgerEntryType.REFUND_ADJUSTMENT);
		refundRow.setGrossTariff(adjustment.grossTariff());
		refundRow.setMealRevenue(adjustment.mealRevenue());
		refundRow.setPlatformCommission(adjustment.platformCommission());
		refundRow.setGstOnCommission(adjustment.gstOnCommission());
		refundRow.setTcsDeducted(adjustment.tcsDeducted());
		refundRow.setNetOwnerPayout(adjustment.netOwnerPayout());
		refundRow.setSettlementStatus(SettlementStatus.PENDING);
		payoutLedgerRepository.save(refundRow);

		if (refundRatio.compareTo(BigDecimal.ZERO) > 0) {
			boolean hadTcs = original.tcsDeducted().compareTo(BigDecimal.ZERO) > 0 || property.isGstRegistered();
			if (!hadTcs && refundAmount.compareTo(BigDecimal.ZERO) > 0) {
				BigDecimal stayCharges = booking.getTotalPayable().subtract(booking.getSecurityDeposit());
				BigDecimal stayRefund = stayCharges.multiply(refundRatio).setScale(2, RoundingMode.HALF_UP);
				BigDecimal creditGst = booking.getGstAmount().multiply(refundRatio).setScale(2, RoundingMode.HALF_UP).negate();
				BigDecimal creditTotal = stayRefund.negate().setScale(2, RoundingMode.HALF_UP);
				BigDecimal creditTaxable = creditTotal.subtract(creditGst).setScale(2, RoundingMode.HALF_UP);
				issueSequentialInvoice(booking, property, InvoiceType.CREDIT_NOTE, creditTaxable, creditGst, creditTotal);
			}
			else if (hadTcs && adjustment.platformCommission().compareTo(BigDecimal.ZERO) != 0) {
				BigDecimal creditTaxable = adjustment.platformCommission().setScale(2, RoundingMode.HALF_UP);
				BigDecimal creditGst = adjustment.gstOnCommission().setScale(2, RoundingMode.HALF_UP);
				BigDecimal creditTotal = creditTaxable.add(creditGst).setScale(2, RoundingMode.HALF_UP);
				issueSequentialInvoice(booking, property, InvoiceType.CREDIT_NOTE, creditTaxable, creditGst, creditTotal);
			}
		}
	}

	private EcoLedgerBreakdown loadOriginalSnapshotOrCalculate(BookingEntity booking, PropertyEntity property) {
		Optional<PayoutLedgerEntity> originalRow = payoutLedgerRepository
				.findFirstByBookingIdAndEntryTypeOrderByCreatedAtAsc(booking.getId(), LedgerEntryType.BOOKING);
		if (originalRow.isPresent()) {
			PayoutLedgerEntity r = originalRow.get();
			return new EcoLedgerBreakdown(
					r.getGrossTariff(),
					r.getMealRevenue(),
					r.getPlatformCommission(),
					r.getGstOnCommission(),
					r.getTcsDeducted(),
					r.getNetOwnerPayout());
		}
		return calculator.calculateForConfirmedBooking(booking, property);
	}

	@Transactional(readOnly = true)
	public byte[] loadBookingInvoicePdf(BookingEntity booking) {
		InvoiceEntity invoice = invoiceRepository
				.findFirstByBookingIdAndInvoiceTypeOrderByIssuedAtAsc(booking.getId(), InvoiceType.GUEST_ACCOMMODATION)
				.orElseThrow(() -> new ResourceNotFoundException("INVOICE_NOT_FOUND",
						"Guest accommodation invoice not issued for booking " + booking.getBookingCode()));
		if (invoice.getPdfR2Key() == null || invoice.getPdfR2Key().isBlank()) {
			throw new ResourceNotFoundException("INVOICE_PDF_NOT_FOUND", "Invoice PDF missing");
		}
		return storageAdapter.readPrivateObject(invoice.getPdfR2Key());
	}

	private InvoiceEntity issueSequentialInvoice(
			BookingEntity booking,
			PropertyEntity property,
			InvoiceType invoiceType,
			BigDecimal taxableAmount,
			BigDecimal gstAmount,
			BigDecimal totalAmount) {
		LocalDate todayIst = LocalDate.now(IST);
		String fy = resolveIndianFinancialYear(todayIst);
		String shortFy = resolveShortFinancialYear(todayIst);
		invoiceRepository.lockFinancialYearSequence(fy);
		long nextSeq = invoiceRepository.countByFinancialYear(fy) + 1;
		String invoiceNumber = String.format("INV/%s/%05d", shortFy, nextSeq);

		InvoiceEntity invoice = new InvoiceEntity();
		invoice.setBookingId(booking.getId());
		invoice.setInvoiceNumber(invoiceNumber);
		invoice.setInvoiceType(invoiceType);
		invoice.setFinancialYear(fy);
		invoice.setTaxableAmount(taxableAmount);
		invoice.setGstAmount(gstAmount);
		invoice.setTotalAmount(totalAmount);

		byte[] pdfBytes = pdfGenerator.generateInvoicePdf(invoice, booking, property);
		String safeKey = "invoices/" + fy + "/" + invoiceNumber.replace('/', '_') + ".pdf";
		storageAdapter.uploadInvoice(safeKey, pdfBytes, "application/pdf");
		invoice.setPdfR2Key(safeKey);

		return invoiceRepository.save(invoice);
	}

	public static String resolveShortFinancialYear(LocalDate date) {
		int year = date.getYear();
		int startYear = date.getMonthValue() >= 4 ? year : year - 1;
		return String.format("%02d-%02d", startYear % 100, (startYear + 1) % 100);
	}

	public static String resolveIndianFinancialYear(LocalDate date) {
		int year = date.getYear();
		int startYear = date.getMonthValue() >= 4 ? year : year - 1;
		int endTwoDigits = (startYear + 1) % 100;
		return String.format("%d-%02d", startYear, endTwoDigits);
	}
}
