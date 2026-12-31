package com.homestay.pricing.service;

import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.pricing.dto.PricingOverrideResponse;
import com.homestay.pricing.dto.PricingOverrideUpsertRequest;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;

@Service
public class AdminPricingOverrideService {

	private final PricingOverrideRepository overrideRepository;
	private final UnitRepository unitRepository;
	private final AdminAuditLogger auditLogger;

	public AdminPricingOverrideService(
			PricingOverrideRepository overrideRepository,
			UnitRepository unitRepository,
			AdminAuditLogger auditLogger) {
		this.overrideRepository = overrideRepository;
		this.unitRepository = unitRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<PricingOverrideResponse> listByUnit(UUID unitId) {
		if (!unitRepository.existsById(unitId)) {
			throw new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found");
		}
		return overrideRepository.findByUnitIdOrderByStart(unitId)
				.stream().map(PricingOverrideResponse::from).toList();
	}

	@Transactional
	public PricingOverrideResponse create(UUID unitId, PricingOverrideUpsertRequest request, UUID actorUserId) {
		if (!unitRepository.existsById(unitId)) {
			throw new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found");
		}
		validateDates(request);
		PricingOverrideEntity entity = new PricingOverrideEntity();
		entity.setUnitId(unitId);
		entity.setOverrideDates(new LocalDateRange(request.startDate(), request.endDate()));
		entity.setNightlyPrice(request.nightlyPrice().setScale(2, RoundingMode.HALF_UP));
		entity.setMinNights(request.minNights());
		entity.setLabel(request.label() != null && !request.label().isBlank() ? request.label().trim() : null);

		try {
			PricingOverrideEntity saved = overrideRepository.saveAndFlush(entity);
			auditLogger.logMutation(actorUserId, "CREATE", "PRICING_OVERRIDE", saved.getId());
			return PricingOverrideResponse.from(saved);
		}
		catch (DataIntegrityViolationException ex) {
			throw new ConflictException("OVERLAPPING_PRICING_OVERRIDE",
					"Pricing override dates overlap with an existing override for this unit");
		}
	}

	@Transactional
	public void delete(UUID overrideId, UUID actorUserId) {
		PricingOverrideEntity entity = overrideRepository.findById(overrideId)
				.orElseThrow(() -> new ResourceNotFoundException("PRICING_OVERRIDE_NOT_FOUND",
						"Pricing override not found"));
		overrideRepository.delete(entity);
		auditLogger.logMutation(actorUserId, "DELETE", "PRICING_OVERRIDE", overrideId);
	}

	private static void validateDates(PricingOverrideUpsertRequest req) {
		if (!req.endDate().isAfter(req.startDate())) {
			throw new BadRequestException("INVALID_OVERRIDE_DATES",
					"endDate must be strictly after startDate (half-open range [startDate, endDate))");
		}
	}
}
