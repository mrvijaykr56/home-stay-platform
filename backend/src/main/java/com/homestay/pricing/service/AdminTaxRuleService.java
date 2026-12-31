package com.homestay.pricing.service;

import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.dto.TaxRuleResponse;
import com.homestay.pricing.dto.TaxRuleUpsertRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;

@Service
public class AdminTaxRuleService {

	private static final BigDecimal UNBOUNDED_TARIFF = new BigDecimal("999999999999.99");
	private static final LocalDate UNBOUNDED_DATE = LocalDate.of(9999, 12, 31);

	private final TaxRuleRepository taxRuleRepository;
	private final AdminAuditLogger auditLogger;

	public AdminTaxRuleService(TaxRuleRepository taxRuleRepository, AdminAuditLogger auditLogger) {
		this.taxRuleRepository = taxRuleRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<TaxRuleResponse> listAll() {
		return taxRuleRepository.findAllByOrderByEffectiveFromDescMinNightlyTariffAsc()
				.stream().map(TaxRuleResponse::from).toList();
	}

	@Transactional
	public TaxRuleResponse create(TaxRuleUpsertRequest request, UUID actorUserId) {
		validateAndCheckOverlap(null, request);
		TaxRuleEntity entity = new TaxRuleEntity();
		applyFields(entity, request);
		try {
			TaxRuleEntity saved = taxRuleRepository.saveAndFlush(entity);
			auditLogger.logMutation(actorUserId, "CREATE", "TAX_RULE", saved.getId());
			return TaxRuleResponse.from(saved);
		}
		catch (DataIntegrityViolationException ex) {
			throw new ConflictException("OVERLAPPING_TAX_SLAB",
					"Tax rule overlaps with an existing GST slab for the same effective period");
		}
	}

	@Transactional
	public TaxRuleResponse update(UUID taxRuleId, TaxRuleUpsertRequest request, UUID actorUserId) {
		TaxRuleEntity entity = taxRuleRepository.findById(taxRuleId)
				.orElseThrow(() -> new ResourceNotFoundException("TAX_RULE_NOT_FOUND", "Tax rule not found"));
		validateAndCheckOverlap(taxRuleId, request);
		applyFields(entity, request);
		try {
			TaxRuleEntity saved = taxRuleRepository.saveAndFlush(entity);
			auditLogger.logMutation(actorUserId, "UPDATE", "TAX_RULE", saved.getId());
			return TaxRuleResponse.from(saved);
		}
		catch (DataIntegrityViolationException ex) {
			throw new ConflictException("OVERLAPPING_TAX_SLAB",
					"Tax rule overlaps with an existing GST slab for the same effective period");
		}
	}

	@Transactional
	public void delete(UUID taxRuleId, UUID actorUserId) {
		TaxRuleEntity entity = taxRuleRepository.findById(taxRuleId)
				.orElseThrow(() -> new ResourceNotFoundException("TAX_RULE_NOT_FOUND", "Tax rule not found"));
		taxRuleRepository.delete(entity);
		auditLogger.logMutation(actorUserId, "DELETE", "TAX_RULE", taxRuleId);
	}

	private void validateAndCheckOverlap(UUID excludeId, TaxRuleUpsertRequest req) {
		if (req.maxNightlyTariff() != null && req.maxNightlyTariff().compareTo(req.minNightlyTariff()) <= 0) {
			throw new BadRequestException("INVALID_TARIFF_RANGE",
					"maxNightlyTariff must be strictly greater than minNightlyTariff");
		}
		if (req.effectiveTo() != null && req.effectiveTo().isBefore(req.effectiveFrom())) {
			throw new BadRequestException("INVALID_EFFECTIVE_DATES",
					"effectiveTo must be on or after effectiveFrom");
		}
		BigDecimal minTariff = req.minNightlyTariff().setScale(2, RoundingMode.HALF_UP);
		BigDecimal maxTariff = req.maxNightlyTariff() != null
				? req.maxNightlyTariff().setScale(2, RoundingMode.HALF_UP)
				: UNBOUNDED_TARIFF;
		LocalDate effectiveTo = req.effectiveTo() != null ? req.effectiveTo() : UNBOUNDED_DATE;

		List<TaxRuleEntity> overlapping = excludeId == null
				? taxRuleRepository.findOverlappingSlabs(minTariff, maxTariff, req.effectiveFrom(), effectiveTo)
				: taxRuleRepository.findOverlappingSlabsExcludingId(
						excludeId, minTariff, maxTariff, req.effectiveFrom(), effectiveTo);
		if (!overlapping.isEmpty()) {
			throw new ConflictException("OVERLAPPING_TAX_SLAB",
					"Tax rule overlaps with an existing GST slab for the same effective period");
		}
	}

	private static void applyFields(TaxRuleEntity entity, TaxRuleUpsertRequest req) {
		entity.setMinNightlyTariff(req.minNightlyTariff().setScale(2, RoundingMode.HALF_UP));
		entity.setMaxNightlyTariff(req.maxNightlyTariff() != null
				? req.maxNightlyTariff().setScale(2, RoundingMode.HALF_UP)
				: null);
		entity.setGstPct(req.gstPct().setScale(2, RoundingMode.HALF_UP));
		entity.setEffectiveFrom(req.effectiveFrom());
		entity.setEffectiveTo(req.effectiveTo());
		entity.setDescription(req.description().trim());
	}
}
