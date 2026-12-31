package com.homestay.catalog.service;

import com.homestay.catalog.dto.UnitResponse;
import com.homestay.catalog.dto.UnitUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;

@Service
public class AdminUnitService {

	private final UnitRepository unitRepository;
	private final PropertyRepository propertyRepository;
	private final AdminAuditLogger auditLogger;

	public AdminUnitService(
			UnitRepository unitRepository,
			PropertyRepository propertyRepository,
			AdminAuditLogger auditLogger) {
		this.unitRepository = unitRepository;
		this.propertyRepository = propertyRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<UnitResponse> listByProperty(UUID propertyId) {
		ensurePropertyExists(propertyId);
		return unitRepository.findByPropertyIdOrderByUnitTypeAscNameAsc(propertyId)
				.stream().map(UnitResponse::from).toList();
	}

	@Transactional
	public UnitResponse create(UUID propertyId, UnitUpsertRequest request, UUID actorUserId) {
		ensurePropertyExists(propertyId);
		validateUnitHierarchyAndCapacity(propertyId, null, request);

		UnitEntity entity = new UnitEntity();
		entity.setPropertyId(propertyId);
		applyFields(entity, request);
		UnitEntity saved = unitRepository.save(entity);
		auditLogger.logMutation(actorUserId, "CREATE", "UNIT", saved.getId());
		return UnitResponse.from(saved);
	}

	@Transactional
	public UnitResponse update(UUID unitId, UnitUpsertRequest request, UUID actorUserId) {
		UnitEntity entity = findUnit(unitId);
		if (entity.getUnitType() == UnitType.ENTIRE_VILLA
				&& request.unitType() == UnitType.ROOM
				&& unitRepository.existsByParentUnitId(unitId)) {
			throw new ConflictException("UNIT_HAS_CHILDREN",
					"Cannot convert ENTIRE_VILLA with existing child ROOM units to ROOM");
		}
		validateUnitHierarchyAndCapacity(entity.getPropertyId(), unitId, request);
		applyFields(entity, request);
		UnitEntity saved = unitRepository.save(entity);
		auditLogger.logMutation(actorUserId, "UPDATE", "UNIT", saved.getId());
		return UnitResponse.from(saved);
	}

	@Transactional
	public UnitResponse setActive(UUID unitId, boolean active, UUID actorUserId) {
		UnitEntity entity = findUnit(unitId);
		entity.setActive(active);
		UnitEntity saved = unitRepository.save(entity);
		auditLogger.logMutation(actorUserId, active ? "ACTIVATE" : "DEACTIVATE", "UNIT", saved.getId());
		return UnitResponse.from(saved);
	}

	private void validateUnitHierarchyAndCapacity(UUID propertyId, UUID selfId, UnitUpsertRequest req) {
		if (req.maxGuests() < req.baseGuests()) {
			throw new BadRequestException("INVALID_GUEST_CAPACITY", "maxGuests must be >= baseGuests");
		}
		if (req.unitType() == UnitType.ENTIRE_VILLA) {
			if (req.parentUnitId() != null) {
				throw new BadRequestException("ENTIRE_VILLA_CANNOT_HAVE_PARENT",
						"ENTIRE_VILLA unit must have null parentUnitId");
			}
			return;
		}
		// ROOM must belong to an ENTIRE_VILLA in the exact same property
		if (req.parentUnitId() == null) {
			throw new BadRequestException("PARENT_UNIT_REQUIRED",
					"ROOM unit must reference a parent ENTIRE_VILLA unit");
		}
		if (req.parentUnitId().equals(selfId)) {
			throw new BadRequestException("SELF_PARENT_INVALID", "Unit cannot be its own parent");
		}
		UnitEntity parent = unitRepository.findById(req.parentUnitId())
				.orElseThrow(() -> new ResourceNotFoundException("PARENT_UNIT_NOT_FOUND",
						"Parent unit not found"));
		if (!parent.getPropertyId().equals(propertyId)) {
			throw new BadRequestException("CROSS_PROPERTY_PARENT_INVALID",
					"Parent unit must belong to the same property");
		}
		if (parent.getUnitType() != UnitType.ENTIRE_VILLA) {
			throw new BadRequestException("PARENT_MUST_BE_ENTIRE_VILLA",
					"ROOM parent unit must have unitType ENTIRE_VILLA");
		}
	}

	private void ensurePropertyExists(UUID propertyId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
	}

	private UnitEntity findUnit(UUID unitId) {
		return unitRepository.findById(unitId)
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
	}

	private static void applyFields(UnitEntity entity, UnitUpsertRequest req) {
		entity.setParentUnitId(req.parentUnitId());
		entity.setName(req.name().trim());
		entity.setUnitType(req.unitType());
		entity.setBaseGuests(req.baseGuests());
		entity.setMaxGuests(req.maxGuests());
		entity.setWeekdayPrice(req.weekdayPrice().setScale(2, RoundingMode.HALF_UP));
		entity.setWeekendPrice(req.weekendPrice().setScale(2, RoundingMode.HALF_UP));
		entity.setExtraGuestPrice(req.extraGuestPrice().setScale(2, RoundingMode.HALF_UP));
	}
}
