package com.homestay.finance.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.OwnerPortalService;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.finance.dto.Gstr8ReportResponse;
import com.homestay.finance.dto.Gstr8RowDto;
import com.homestay.finance.dto.InvoiceSummaryDto;
import com.homestay.finance.dto.PayoutLedgerEntryDto;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.repository.PayoutLedgerRepository;

@Service
public class AdminFinanceService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
	private static final BigDecimal TWO = new BigDecimal("2");

	private final PayoutLedgerRepository ledgerRepository;
	private final InvoiceRepository invoiceRepository;
	private final BookingRepository bookingRepository;
	private final PropertyRepository propertyRepository;
	private final UserRepository userRepository;
	private final OwnerPayoutService ownerPayoutService;
	private final ObjectStorageAdapter storageAdapter;
	private final AdminAuditLogger auditLogger;

	public AdminFinanceService(
			PayoutLedgerRepository ledgerRepository,
			InvoiceRepository invoiceRepository,
			BookingRepository bookingRepository,
			PropertyRepository propertyRepository,
			UserRepository userRepository,
			OwnerPayoutService ownerPayoutService,
			ObjectStorageAdapter storageAdapter,
			AdminAuditLogger auditLogger) {
		this.ledgerRepository = ledgerRepository;
		this.invoiceRepository = invoiceRepository;
		this.bookingRepository = bookingRepository;
		this.propertyRepository = propertyRepository;
		this.userRepository = userRepository;
		this.ownerPayoutService = ownerPayoutService;
		this.storageAdapter = storageAdapter;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public byte[] loadInvoicePdf(UUID invoiceId) {
		InvoiceEntity invoice = invoiceRepository.findById(invoiceId)
				.orElseThrow(() -> new ResourceNotFoundException("INVOICE_NOT_FOUND", "Invoice not found"));
		if (invoice.getPdfR2Key() == null || invoice.getPdfR2Key().isBlank()) {
			throw new ResourceNotFoundException("INVOICE_PDF_NOT_FOUND", "Invoice PDF missing");
		}
		return storageAdapter.readPrivateObject(invoice.getPdfR2Key());
	}

	@Transactional(readOnly = true)
	public List<PayoutLedgerEntryDto> listLedger(String monthParam, SettlementStatus statusFilter) {
		List<PayoutLedgerEntity> rows;
		if (monthParam != null && !monthParam.isBlank()) {
			YearMonth ym = OwnerPortalService.parseMonthOrCurrent(monthParam);
			Instant start = ym.atDay(1).atStartOfDay(IST).toInstant();
			Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();
			rows = ledgerRepository.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(start, end);
		}
		else {
			rows = ledgerRepository.findAllByOrderByCreatedAtDesc();
		}
		if (statusFilter != null) {
			rows = rows.stream().filter(r -> r.getSettlementStatus() == statusFilter).toList();
		}
		return ownerPayoutService.enrichLedgerEntries(rows);
	}

	@Transactional
	public PayoutLedgerEntryDto markSettled(UUID ledgerId, String settlementReference, UUID actorUserId) {
		PayoutLedgerEntity entry = ledgerRepository.findById(ledgerId)
				.orElseThrow(() -> new ResourceNotFoundException("LEDGER_NOT_FOUND", "Payout ledger entry not found"));
		if (entry.getSettlementStatus() == SettlementStatus.SETTLED) {
			throw new BadRequestException("LEDGER_ALREADY_SETTLED", "Payout entry is already settled");
		}
		entry.setSettlementStatus(SettlementStatus.SETTLED);
		entry.setSettlementReference(settlementReference.trim());
		entry.setSettledAt(Instant.now());
		PayoutLedgerEntity saved = ledgerRepository.save(entry);
		auditLogger.logMutation(actorUserId, "SETTLE_PAYOUT", "PAYOUT_LEDGER", ledgerId);
		return ownerPayoutService.enrichLedgerEntries(List.of(saved)).get(0);
	}

	@Transactional(readOnly = true)
	public List<InvoiceSummaryDto> listInvoices(String monthParam) {
		List<InvoiceEntity> invoices;
		if (monthParam != null && !monthParam.isBlank()) {
			YearMonth ym = OwnerPortalService.parseMonthOrCurrent(monthParam);
			Instant start = ym.atDay(1).atStartOfDay(IST).toInstant();
			Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();
			invoices = invoiceRepository.findByIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtDesc(start, end);
		}
		else {
			invoices = invoiceRepository.findAllByOrderByIssuedAtDesc();
		}
		if (invoices.isEmpty()) {
			return List.of();
		}
		List<UUID> bookingIds = invoices.stream().map(InvoiceEntity::getBookingId).distinct().toList();
		Map<UUID, BookingEntity> bookingMap = bookingRepository.findAllById(bookingIds).stream()
				.collect(Collectors.toMap(BookingEntity::getId, Function.identity()));

		return invoices.stream().map(inv -> {
			BookingEntity b = bookingMap.get(inv.getBookingId());
			return new InvoiceSummaryDto(
					inv.getId(),
					inv.getBookingId(),
					b != null ? b.getBookingCode() : "",
					inv.getInvoiceNumber(),
					inv.getInvoiceType(),
					inv.getFinancialYear(),
					inv.getTaxableAmount(),
					inv.getGstAmount(),
					inv.getTotalAmount(),
					inv.getIssuedAt());
		}).toList();
	}

	@Transactional(readOnly = true)
	public Gstr8ReportResponse generateGstr8Report(String monthParam) {
		YearMonth ym = OwnerPortalService.parseMonthOrCurrent(monthParam);
		Instant start = ym.atDay(1).atStartOfDay(IST).toInstant();
		Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();

		List<PayoutLedgerEntity> monthRows = ledgerRepository
				.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(start, end);
		if (monthRows.isEmpty()) {
			return new Gstr8ReportResponse(ym.toString(), ZERO, ZERO, ZERO, ZERO, ZERO, List.of());
		}

		List<UUID> bookingIds = monthRows.stream().map(PayoutLedgerEntity::getBookingId).distinct().toList();
		Map<UUID, BookingEntity> bookingMap = bookingRepository.findAllById(bookingIds).stream()
				.collect(Collectors.toMap(BookingEntity::getId, Function.identity()));

		List<UUID> propIds = bookingMap.values().stream().map(BookingEntity::getPropertyId).distinct().toList();
		Map<UUID, PropertyEntity> propMap = propertyRepository.findAllById(propIds).stream()
				.collect(Collectors.toMap(PropertyEntity::getId, Function.identity()));

		List<UUID> ownerIds = monthRows.stream().map(PayoutLedgerEntity::getOwnerId).distinct().toList();
		Map<UUID, UserEntity> ownerMap = userRepository.findAllById(ownerIds).stream()
				.collect(Collectors.toMap(UserEntity::getId, Function.identity()));

		List<Gstr8RowDto> gstr8Rows = new ArrayList<>();
		BigDecimal totalTaxable = ZERO;
		BigDecimal totalIgst = ZERO;
		BigDecimal totalCgst = ZERO;
		BigDecimal totalSgst = ZERO;
		BigDecimal totalTcs = ZERO;

		for (PayoutLedgerEntity entry : monthRows) {
			BookingEntity booking = bookingMap.get(entry.getBookingId());
			if (booking == null) {
				continue;
			}
			PropertyEntity prop = propMap.get(booking.getPropertyId());
			if (prop == null) {
				continue;
			}
			boolean hasHistoricalTcs = entry.getTcsDeducted().compareTo(BigDecimal.ZERO) != 0;
			if (!hasHistoricalTcs && !prop.isGstRegistered()) {
				// GSTR-8 Section 52 applies exclusively to GST-registered suppliers
				continue;
			}
			UserEntity owner = ownerMap.get(entry.getOwnerId());
			BigDecimal netTaxable = entry.getGrossTariff().add(entry.getMealRevenue()).setScale(2, RoundingMode.HALF_UP);
			BigDecimal tcs = entry.getTcsDeducted().setScale(2, RoundingMode.HALF_UP);

			boolean interState = booking.getIgstAmount().compareTo(BigDecimal.ZERO) > 0
					|| (booking.getGuestState() != null && !booking.getGuestState().isBlank()
							&& !booking.getGuestState().trim().equalsIgnoreCase(prop.getState().trim()));
			BigDecimal igstTcs = ZERO;
			BigDecimal cgstTcs = ZERO;
			BigDecimal sgstTcs = ZERO;
			if (interState) {
				igstTcs = tcs;
			}
			else {
				cgstTcs = tcs.divide(TWO, 2, RoundingMode.HALF_UP);
				sgstTcs = tcs.subtract(cgstTcs).setScale(2, RoundingMode.HALF_UP);
			}

			totalTaxable = totalTaxable.add(netTaxable);
			totalIgst = totalIgst.add(igstTcs);
			totalCgst = totalCgst.add(cgstTcs);
			totalSgst = totalSgst.add(sgstTcs);
			totalTcs = totalTcs.add(tcs);

			gstr8Rows.add(new Gstr8RowDto(
					prop.getId(),
					prop.getName(),
					owner != null ? owner.getFullName() : "Owner",
					prop.getGstin() != null ? prop.getGstin() : "",
					booking.getBookingCode(),
					entry.getCreatedAt().atZone(IST).toLocalDate(),
					entry.getEntryType(),
					netTaxable,
					igstTcs,
					cgstTcs,
					sgstTcs,
					tcs));
		}

		return new Gstr8ReportResponse(
				ym.toString(),
				totalTaxable.setScale(2, RoundingMode.HALF_UP),
				totalIgst.setScale(2, RoundingMode.HALF_UP),
				totalCgst.setScale(2, RoundingMode.HALF_UP),
				totalSgst.setScale(2, RoundingMode.HALF_UP),
				totalTcs.setScale(2, RoundingMode.HALF_UP),
				gstr8Rows);
	}

	@Transactional(readOnly = true)
	public String exportGstr8Csv(String monthParam) {
		Gstr8ReportResponse report = generateGstr8Report(monthParam);
		StringBuilder sb = new StringBuilder();
		sb.append("Month,Owner GSTIN,Owner Name,Property Name,Booking Code,Supply Date,Entry Type,Net Taxable Supply,IGST TCS (0.5%),CGST TCS (0.25%),SGST TCS (0.25%),Total TCS\n");
		for (Gstr8RowDto r : report.rows()) {
			sb.append(report.month()).append(',')
					.append(OwnerPayoutService.csv(r.ownerGstin())).append(',')
					.append(OwnerPayoutService.csv(r.ownerName())).append(',')
					.append(OwnerPayoutService.csv(r.propertyName())).append(',')
					.append(OwnerPayoutService.csv(r.bookingCode())).append(',')
					.append(r.supplyDate()).append(',')
					.append(r.entryType()).append(',')
					.append(r.netTaxableValue()).append(',')
					.append(r.igstTcsAmount()).append(',')
					.append(r.cgstTcsAmount()).append(',')
					.append(r.sgstTcsAmount()).append(',')
					.append(r.totalTcsAmount()).append('\n');
		}
		return sb.toString();
	}
}
