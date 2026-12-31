package com.homestay.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.finance.dto.Gstr8ReportResponse;
import com.homestay.finance.dto.PayoutLedgerEntryDto;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.repository.InvoiceRepository;
import com.homestay.finance.repository.PayoutLedgerRepository;
import com.homestay.finance.service.AdminFinanceService;
import com.homestay.finance.service.OwnerPayoutService;

class AdminFinanceServiceTest {

	@Test
	void adminFinanceServiceCoversLedgerSettleInvoicesAndGstr8() {
		PayoutLedgerRepository ledgerRepo = mock(PayoutLedgerRepository.class);
		InvoiceRepository invoiceRepo = mock(InvoiceRepository.class);
		BookingRepository bookingRepo = mock(BookingRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		UserRepository userRepo = mock(UserRepository.class);
		OwnerPayoutService ownerPayoutSvc = mock(OwnerPayoutService.class);
		com.homestay.common.storage.ObjectStorageAdapter storage = mock(com.homestay.common.storage.ObjectStorageAdapter.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);

		AdminFinanceService svc = new AdminFinanceService(
				ledgerRepo, invoiceRepo, bookingRepo, propRepo, userRepo, ownerPayoutSvc, storage, audit);

		UUID ledgerId = UUID.randomUUID();
		UUID bookingId = UUID.randomUUID();
		UUID propId = UUID.randomUUID();
		UUID ownerId = UUID.randomUUID();

		PayoutLedgerEntity entry = new PayoutLedgerEntity();
		ReflectionTestUtils.setField(entry, "id", ledgerId);
		entry.setBookingId(bookingId);
		entry.setOwnerId(ownerId);
		entry.setGrossTariff(new BigDecimal("10000.00"));
		entry.setMealRevenue(BigDecimal.ZERO);
		entry.setPlatformCommission(new BigDecimal("1800.00"));
		entry.setGstOnCommission(new BigDecimal("324.00"));
		entry.setTcsDeducted(new BigDecimal("50.00"));
		entry.setNetOwnerPayout(new BigDecimal("7826.00"));
		entry.setSettlementStatus(SettlementStatus.PENDING);
		ReflectionTestUtils.setField(entry, "createdAt", Instant.now());

		when(ledgerRepo.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(entry));
		when(ledgerRepo.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(any(), any()))
				.thenReturn(List.of(entry));
		when(ownerPayoutSvc.enrichLedgerEntries(any())).thenReturn(List.of(new PayoutLedgerEntryDto(
				ledgerId, bookingId, "HS-1", ownerId, "Owner", "Villa", "o@t.in",
				LedgerEntryType.BOOKING, entry.getGrossTariff(), BigDecimal.ZERO,
				entry.getPlatformCommission(), entry.getGstOnCommission(), entry.getTcsDeducted(),
				entry.getNetOwnerPayout(), SettlementStatus.PENDING, null, null, Instant.now())));

		assertThat(svc.listLedger(null, SettlementStatus.PENDING)).hasSize(1);
		assertThat(svc.listLedger("2026-12", SettlementStatus.SETTLED)).isNotNull();

		when(ledgerRepo.findById(ledgerId)).thenReturn(Optional.of(entry));
		when(ledgerRepo.save(entry)).thenReturn(entry);
		assertThat(svc.markSettled(ledgerId, "UTR-99", ownerId).bookingCode()).isEqualTo("HS-1");
		assertThatThrownBy(() -> svc.markSettled(ledgerId, "UTR-99", ownerId))
				.isInstanceOf(BadRequestException.class);

		// Invoices
		InvoiceEntity inv = new InvoiceEntity();
		ReflectionTestUtils.setField(inv, "id", UUID.randomUUID());
		inv.setBookingId(bookingId);
		inv.setInvoiceNumber("INV/2026-27/00001");
		inv.setInvoiceType(InvoiceType.GUEST_ACCOMMODATION);
		inv.setFinancialYear("2026-27");
		inv.setTaxableAmount(new BigDecimal("10000.00"));
		inv.setGstAmount(new BigDecimal("1800.00"));
		inv.setTotalAmount(new BigDecimal("11800.00"));
		when(invoiceRepo.findAllByOrderByIssuedAtDesc()).thenReturn(List.of(inv));
		when(invoiceRepo.findByIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtDesc(any(), any()))
				.thenReturn(List.of());

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", bookingId);
		booking.setPropertyId(propId);
		booking.setBookingCode("HS-1");
		booking.setIgstAmount(new BigDecimal("1800.00"));
		when(bookingRepo.findAllById(List.of(bookingId))).thenReturn(List.of(booking));
		assertThat(svc.listInvoices(null)).hasSize(1);
		assertThat(svc.listInvoices("2026-12")).isEmpty();

		// GSTR-8 inter-state Section 52
		PropertyEntity prop = new PropertyEntity();
		ReflectionTestUtils.setField(prop, "id", propId);
		prop.setName("Deodar Crest");
		prop.setGstRegistered(true);
		prop.setGstin("05AABCD1234F1Z5");
		when(propRepo.findAllById(List.of(propId))).thenReturn(List.of(prop));

		UserEntity owner = new UserEntity();
		ReflectionTestUtils.setField(owner, "id", ownerId);
		owner.setFullName("Vikramaditya Pande");
		when(userRepo.findAllById(List.of(ownerId))).thenReturn(List.of(owner));

		Gstr8ReportResponse report = svc.generateGstr8Report("2026-12");
		assertThat(report.totalTcsDeducted()).isEqualByComparingTo("50.00");
		assertThat(report.totalIgstTcs()).isEqualByComparingTo("50.00");
		assertThat(svc.exportGstr8Csv("2026-12")).contains("05AABCD1234F1Z5");
	}
}
