package com.homestay.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.PlatformProperties;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.dto.Gstr8ReportResponse;
import com.homestay.finance.dto.OwnerPayoutSummaryResponse;
import com.homestay.finance.dto.PayoutLedgerEntryDto;
import com.homestay.finance.dto.SettleLedgerRequest;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import com.homestay.finance.controller.AdminFinanceController;
import com.homestay.finance.controller.OwnerPayoutController;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.service.AdminFinanceService;
import com.homestay.finance.service.InvoicePdfGenerator;
import com.homestay.finance.service.OwnerPayoutService;

class FinanceControllersAndPdfTest {

	private static final UUID ACTOR = UUID.randomUUID();
	private static final AuthenticatedUser ADMIN =
			new AuthenticatedUser(ACTOR, UserRole.ADMIN, "+919999999999", "admin@test.in");

	@Test
	void adminFinanceAndOwnerPayoutControllersDelegateCleanly() {
		AdminFinanceService adminSvc = mock(AdminFinanceService.class);
		AdminFinanceController adminCtrl = new AdminFinanceController(adminSvc);

		UUID ledgerId = UUID.randomUUID();
		PayoutLedgerEntryDto entry = new PayoutLedgerEntryDto(
				ledgerId, UUID.randomUUID(), "HS-1", ACTOR, "Owner", "Deodar Crest", "owner@test.in",
				LedgerEntryType.BOOKING,
				new BigDecimal("10000"), BigDecimal.ZERO, new BigDecimal("1800"),
				new BigDecimal("324"), BigDecimal.ZERO, new BigDecimal("7876"),
				SettlementStatus.SETTLED, "UTR123", Instant.now(), Instant.now());

		when(adminSvc.listLedger("2026-12", SettlementStatus.PENDING)).thenReturn(List.of(entry));
		assertThat(adminCtrl.listLedger("2026-12", SettlementStatus.PENDING).getBody()).hasSize(1);

		when(adminSvc.markSettled(ledgerId, "UTR123", ACTOR)).thenReturn(entry);
		assertThat(adminCtrl.markSettled(ledgerId, new SettleLedgerRequest("UTR123"), ADMIN).getBody().settlementStatus())
				.isEqualTo(SettlementStatus.SETTLED);

		when(adminSvc.listInvoices("2026-12")).thenReturn(List.of());
		assertThat(adminCtrl.listInvoices("2026-12").getBody()).isEmpty();

		Gstr8ReportResponse gstr8 = new Gstr8ReportResponse(
				"2026-12", BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, List.of());
		when(adminSvc.generateGstr8Report("2026-12")).thenReturn(gstr8);
		assertThat(adminCtrl.exportGstr8("2026-12", "json").getStatusCode()).isEqualTo(HttpStatus.OK);

		when(adminSvc.exportGstr8Csv("2026-12")).thenReturn("gstin,tcs\n");
		assertThat(adminCtrl.exportGstr8("2026-12", "csv").getStatusCode()).isEqualTo(HttpStatus.OK);

		OwnerPayoutService ownerSvc = mock(OwnerPayoutService.class);
		OwnerPayoutController ownerCtrl = new OwnerPayoutController(ownerSvc);
		OwnerPayoutSummaryResponse summary = new OwnerPayoutSummaryResponse(
				ACTOR, "2026-12", BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
				BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, List.of());
		when(ownerSvc.getOwnerPayouts(ACTOR, "2026-12", ADMIN)).thenReturn(summary);
		assertThat(ownerCtrl.listPayouts(ACTOR, "2026-12", ADMIN).getBody().month()).isEqualTo("2026-12");

		when(ownerSvc.exportCsv(ACTOR, "2026-12", ADMIN)).thenReturn("booking,net\n");
		assertThat(ownerCtrl.exportCsv(ACTOR, "2026-12", ADMIN).getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	@Test
	void invoicePdfGeneratorProducesValidPdfBytes() {
		PlatformProperties props = new PlatformProperties();
		props.setLegalName("Haven & Hearth Hospitality Pvt. Ltd.");
		props.setGstin("27AABCH1234F1Z2");
		props.setState("Maharashtra");
		InvoicePdfGenerator generator = new InvoicePdfGenerator(props);

		InvoiceEntity invoice = new InvoiceEntity();
		invoice.setInvoiceNumber("INV/2026-27/00001");
		invoice.setInvoiceType(InvoiceType.GUEST_ACCOMMODATION);
		invoice.setFinancialYear("2026-27");
		invoice.setTaxableAmount(new BigDecimal("10000.00"));
		invoice.setGstAmount(new BigDecimal("1800.00"));
		invoice.setTotalAmount(new BigDecimal("11800.00"));

		BookingEntity booking = new BookingEntity();
		booking.setBookingCode("HS-PDF001");
		booking.setCheckIn(LocalDate.of(2027, 4, 10));
		booking.setCheckOut(LocalDate.of(2027, 4, 12));
		booking.setCgstAmount(new BigDecimal("900.00"));
		booking.setSgstAmount(new BigDecimal("900.00"));
		booking.setIgstAmount(BigDecimal.ZERO);
		booking.setSecurityDeposit(new BigDecimal("10000.00"));

		PropertyEntity property = new PropertyEntity();
		property.setName("Deodar Crest Heritage Villa");
		property.setCity("Nainital");
		property.setState("Uttarakhand");

		byte[] pdf = generator.generateInvoicePdf(invoice, booking, property);
		assertThat(pdf).isNotEmpty();
		assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");
	}
}
