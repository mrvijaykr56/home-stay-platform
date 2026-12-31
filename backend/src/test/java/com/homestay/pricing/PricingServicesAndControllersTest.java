package com.homestay.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.pricing.dto.BookingQuoteRequest;
import com.homestay.pricing.dto.BookingQuoteResponse;
import com.homestay.pricing.dto.PricingOverrideUpsertRequest;
import com.homestay.pricing.dto.TaxRuleUpsertRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import com.homestay.pricing.controller.AdminPricingOverrideController;
import com.homestay.pricing.controller.AdminTaxRuleController;
import com.homestay.pricing.controller.BookingQuoteController;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.service.AdminPricingOverrideService;
import com.homestay.pricing.service.AdminTaxRuleService;
import com.homestay.pricing.service.PricingService;

class PricingServicesAndControllersTest {

	private static final UUID ACTOR = UUID.randomUUID();
	private static final AuthenticatedUser PRINCIPAL =
			new AuthenticatedUser(ACTOR, UserRole.ADMIN, "+919999999999", "admin@test.in");

	@Test
	void taxRuleServiceAndControllerCoverCrudAndOverlapValidation() {
		TaxRuleRepository repo = mock(TaxRuleRepository.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);
		AdminTaxRuleService svc = new AdminTaxRuleService(repo, audit);
		AdminTaxRuleController ctrl = new AdminTaxRuleController(svc);

		TaxRuleUpsertRequest req = new TaxRuleUpsertRequest(
				BigDecimal.ZERO, new BigDecimal("7500.00"), new BigDecimal("12.00"),
				LocalDate.of(2026, 4, 1), null, "GST 12%");

		when(repo.findOverlappingSlabs(any(), any(), any(), any())).thenReturn(List.of());
		when(repo.saveAndFlush(any(TaxRuleEntity.class))).thenAnswer(inv -> inv.getArgument(0));
		assertThat(ctrl.create(req, PRINCIPAL).getBody().gstPct()).isEqualByComparingTo("12.00");

		when(repo.findAllByOrderByEffectiveFromDescMinNightlyTariffAsc()).thenReturn(List.of());
		assertThat(ctrl.listAll().getBody()).isEmpty();

		UUID id = UUID.randomUUID();
		when(repo.findById(id)).thenReturn(Optional.of(new TaxRuleEntity()));
		when(repo.findOverlappingSlabsExcludingId(any(), any(), any(), any(), any())).thenReturn(List.of());
		assertThat(ctrl.update(id, req, PRINCIPAL).getBody().description()).isEqualTo("GST 12%");
		assertThat(ctrl.delete(id, PRINCIPAL).getStatusCode().value()).isEqualTo(204);

		// Overlapping slab
		when(repo.findOverlappingSlabs(any(), any(), any(), any())).thenReturn(List.of(new TaxRuleEntity()));
		assertThatThrownBy(() -> svc.create(req, ACTOR)).isInstanceOf(ConflictException.class);

		// Inverted tariff range
		TaxRuleUpsertRequest badRange = new TaxRuleUpsertRequest(
				new BigDecimal("8000"), new BigDecimal("7500"), new BigDecimal("12"),
				LocalDate.of(2026, 4, 1), null, "bad");
		assertThatThrownBy(() -> svc.create(badRange, ACTOR)).isInstanceOf(BadRequestException.class);
	}

	@Test
	void pricingOverrideAndBookingQuoteControllersWork() {
		PricingOverrideRepository overrideRepo = mock(PricingOverrideRepository.class);
		UnitRepository unitRepo = mock(UnitRepository.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);
		AdminPricingOverrideService svc = new AdminPricingOverrideService(overrideRepo, unitRepo, audit);
		AdminPricingOverrideController ctrl = new AdminPricingOverrideController(svc);

		UUID unitId = UUID.randomUUID();
		when(unitRepo.existsById(unitId)).thenReturn(true);
		when(overrideRepo.findByUnitIdOrderByStart(unitId)).thenReturn(List.of());
		assertThat(ctrl.listByUnit(unitId).getBody()).isEmpty();

		PricingOverrideUpsertRequest req = new PricingOverrideUpsertRequest(
				LocalDate.of(2027, 5, 1), LocalDate.of(2027, 5, 5),
				new BigDecimal("25000"), 2, "Peak");
		when(overrideRepo.saveAndFlush(any(PricingOverrideEntity.class))).thenAnswer(inv -> {
			PricingOverrideEntity e = inv.getArgument(0);
			e.setOverrideDates(new LocalDateRange(req.startDate(), req.endDate()));
			return e;
		});
		assertThat(ctrl.create(unitId, req, PRINCIPAL).getBody().label()).isEqualTo("Peak");

		when(overrideRepo.saveAndFlush(any(PricingOverrideEntity.class)))
				.thenThrow(new DataIntegrityViolationException("overlap"));
		assertThatThrownBy(() -> svc.create(unitId, req, ACTOR)).isInstanceOf(ConflictException.class);

		UUID overrideId = UUID.randomUUID();
		when(overrideRepo.findById(overrideId)).thenReturn(Optional.of(new PricingOverrideEntity()));
		assertThat(ctrl.delete(overrideId, PRINCIPAL).getStatusCode().value()).isEqualTo(204);

		// Missing unit
		UUID missing = UUID.randomUUID();
		when(unitRepo.existsById(missing)).thenReturn(false);
		assertThatThrownBy(() -> svc.listByUnit(missing)).isInstanceOf(ResourceNotFoundException.class);

		// BookingQuoteController
		PricingService pricingService = mock(PricingService.class);
		BookingQuoteController quoteCtrl = new BookingQuoteController(pricingService);
		BookingQuoteRequest quoteReq = new BookingQuoteRequest(
				unitId, LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12), 2, 0, null, null, 2, 0, "Uttarakhand");
		BookingQuoteResponse quoteRes = new BookingQuoteResponse(
				UUID.randomUUID(), unitId, 2, 2, 0, true,
				new BigDecimal("10000"), BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null,
				new BigDecimal("10000"), new BigDecimal("12"),
				new BigDecimal("600"), new BigDecimal("600"), BigDecimal.ZERO,
				new BigDecimal("1200"), new BigDecimal("5000"), new BigDecimal("16200"),
				"SECTION_9_5", List.of());
		when(pricingService.calculatePublicQuote(quoteReq)).thenReturn(quoteRes);
		assertThat(quoteCtrl.quote(quoteReq).getBody().totalPayable()).isEqualByComparingTo("16200");
	}
}
