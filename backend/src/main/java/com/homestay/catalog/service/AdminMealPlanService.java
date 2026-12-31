package com.homestay.catalog.service;

import com.homestay.catalog.dto.MealPlanResponse;
import com.homestay.catalog.dto.MealPlanUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.ResourceNotFoundException;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyRepository;

@Service
public class AdminMealPlanService {

	private final MealPlanRepository mealPlanRepository;
	private final PropertyRepository propertyRepository;
	private final AdminAuditLogger auditLogger;

	public AdminMealPlanService(
			MealPlanRepository mealPlanRepository,
			PropertyRepository propertyRepository,
			AdminAuditLogger auditLogger) {
		this.mealPlanRepository = mealPlanRepository;
		this.propertyRepository = propertyRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<MealPlanResponse> listByProperty(UUID propertyId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
		return mealPlanRepository.findByPropertyIdOrderByNameAsc(propertyId)
				.stream().map(MealPlanResponse::from).toList();
	}

	@Transactional
	public MealPlanResponse create(UUID propertyId, MealPlanUpsertRequest request, UUID actorUserId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
		MealPlanEntity entity = new MealPlanEntity();
		entity.setPropertyId(propertyId);
		applyFields(entity, request);
		MealPlanEntity saved = mealPlanRepository.save(entity);
		auditLogger.logMutation(actorUserId, "CREATE", "MEAL_PLAN", saved.getId());
		return MealPlanResponse.from(saved);
	}

	@Transactional
	public MealPlanResponse update(UUID mealPlanId, MealPlanUpsertRequest request, UUID actorUserId) {
		MealPlanEntity entity = mealPlanRepository.findById(mealPlanId)
				.orElseThrow(() -> new ResourceNotFoundException("MEAL_PLAN_NOT_FOUND", "Meal plan not found"));
		applyFields(entity, request);
		MealPlanEntity saved = mealPlanRepository.save(entity);
		auditLogger.logMutation(actorUserId, "UPDATE", "MEAL_PLAN", saved.getId());
		return MealPlanResponse.from(saved);
	}

	@Transactional
	public MealPlanResponse setActive(UUID mealPlanId, boolean active, UUID actorUserId) {
		MealPlanEntity entity = mealPlanRepository.findById(mealPlanId)
				.orElseThrow(() -> new ResourceNotFoundException("MEAL_PLAN_NOT_FOUND", "Meal plan not found"));
		entity.setActive(active);
		MealPlanEntity saved = mealPlanRepository.save(entity);
		auditLogger.logMutation(actorUserId, active ? "ACTIVATE" : "DEACTIVATE", "MEAL_PLAN", saved.getId());
		return MealPlanResponse.from(saved);
	}

	private static void applyFields(MealPlanEntity entity, MealPlanUpsertRequest req) {
		entity.setName(req.name().trim());
		entity.setVegAdultPrice(req.vegAdultPrice().setScale(2, RoundingMode.HALF_UP));
		entity.setNonVegAdultPrice(req.nonVegAdultPrice().setScale(2, RoundingMode.HALF_UP));
		java.math.BigDecimal jainPrice = req.jainAdultPrice() != null ? req.jainAdultPrice() : req.vegAdultPrice();
		entity.setJainAdultPrice(jainPrice.setScale(2, RoundingMode.HALF_UP));
		entity.setChildPrice(req.childPrice().setScale(2, RoundingMode.HALF_UP));
	}
}
