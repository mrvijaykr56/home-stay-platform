package com.homestay.catalog.service;

import com.homestay.catalog.dto.PropertyResponse;
import com.homestay.catalog.dto.PropertyUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.ops.entity.PropertyCaretakerEntity;
import com.homestay.ops.entity.PropertyCaretakerId;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;

@Service
public class AdminPropertyService {

	private static final Pattern GSTIN_PATTERN =
			Pattern.compile("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$");

	private final PropertyRepository propertyRepository;
	private final UserRepository userRepository;
	private final PropertyCaretakerRepository caretakerRepository;
	private final AdminAuditLogger auditLogger;

	public AdminPropertyService(
			PropertyRepository propertyRepository,
			UserRepository userRepository,
			PropertyCaretakerRepository caretakerRepository,
			AdminAuditLogger auditLogger) {
		this.propertyRepository = propertyRepository;
		this.userRepository = userRepository;
		this.caretakerRepository = caretakerRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public Page<PropertyResponse> listAll(Pageable pageable) {
		return propertyRepository.findAll(pageable).map(PropertyResponse::from);
	}

	@Transactional(readOnly = true)
	public PropertyResponse getById(UUID propertyId) {
		return PropertyResponse.from(findProperty(propertyId));
	}

	@Transactional
	public PropertyResponse create(PropertyUpsertRequest request, UUID actorUserId) {
		validateOwner(request.ownerId());
		String slug = request.slug().trim().toLowerCase(Locale.ROOT);
		if (propertyRepository.existsBySlug(slug)) {
			throw new ConflictException("SLUG_ALREADY_EXISTS", "A property with this slug already exists");
		}
		String normalizedGstin = normalizeAndValidateGstin(request.gstRegistered(), request.gstin());

		PropertyEntity entity = new PropertyEntity();
		applyFields(entity, request, slug, normalizedGstin);
		PropertyEntity saved = propertyRepository.save(entity);
		auditLogger.logMutation(actorUserId, "CREATE", "PROPERTY", saved.getId());
		return PropertyResponse.from(saved);
	}

	@Transactional
	public PropertyResponse update(UUID propertyId, PropertyUpsertRequest request, UUID actorUserId) {
		PropertyEntity entity = findProperty(propertyId);
		validateOwner(request.ownerId());
		String slug = request.slug().trim().toLowerCase(Locale.ROOT);
		if (propertyRepository.existsBySlugAndIdNot(slug, propertyId)) {
			throw new ConflictException("SLUG_ALREADY_EXISTS", "A property with this slug already exists");
		}
		String normalizedGstin = normalizeAndValidateGstin(request.gstRegistered(), request.gstin());

		applyFields(entity, request, slug, normalizedGstin);
		PropertyEntity saved = propertyRepository.save(entity);
		auditLogger.logMutation(actorUserId, "UPDATE", "PROPERTY", saved.getId());
		return PropertyResponse.from(saved);
	}

	@Transactional
	public PropertyResponse setPublished(UUID propertyId, boolean published, UUID actorUserId) {
		PropertyEntity entity = findProperty(propertyId);
		entity.setPublished(published);
		PropertyEntity saved = propertyRepository.save(entity);
		auditLogger.logMutation(actorUserId, published ? "PUBLISH" : "UNPUBLISH", "PROPERTY", saved.getId());
		return PropertyResponse.from(saved);
	}

	@Transactional
	public void assignCaretaker(UUID propertyId, UUID caretakerId, UUID actorUserId) {
		findProperty(propertyId);
		UserEntity caretaker = userRepository.findById(caretakerId)
				.orElseThrow(() -> new ResourceNotFoundException("USER_NOT_FOUND", "Caretaker user not found"));
		if (!caretaker.isActive() || caretaker.getRole() != UserRole.CARETAKER) {
			throw new BadRequestException("INVALID_CARETAKER", "Assigned user must be an active CARETAKER");
		}
		PropertyCaretakerId id = new PropertyCaretakerId(propertyId, caretakerId);
		if (!caretakerRepository.existsById(id)) {
			PropertyCaretakerEntity assignment = new PropertyCaretakerEntity();
			assignment.setId(id);
			caretakerRepository.save(assignment);
			auditLogger.logMutation(actorUserId, "ASSIGN_CARETAKER", "PROPERTY", propertyId);
		}
	}

	@Transactional
	public void unassignCaretaker(UUID propertyId, UUID caretakerId, UUID actorUserId) {
		PropertyCaretakerId id = new PropertyCaretakerId(propertyId, caretakerId);
		caretakerRepository.deleteById(id);
		auditLogger.logMutation(actorUserId, "UNASSIGN_CARETAKER", "PROPERTY", propertyId);
	}

	public PropertyEntity findProperty(UUID propertyId) {
		return propertyRepository.findById(propertyId)
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));
	}

	private void validateOwner(UUID ownerId) {
		UserEntity owner = userRepository.findById(ownerId)
				.orElseThrow(() -> new ResourceNotFoundException("OWNER_NOT_FOUND", "Owner user not found"));
		if (!owner.isActive()) {
			throw new BadRequestException("OWNER_INACTIVE", "Owner user is inactive");
		}
		if (owner.getRole() != UserRole.OWNER && owner.getRole() != UserRole.ADMIN) {
			throw new BadRequestException("INVALID_OWNER_ROLE", "Property owner must have OWNER or ADMIN role");
		}
	}

	private static String normalizeAndValidateGstin(boolean gstRegistered, String rawGstin) {
		if (!gstRegistered) {
			if (rawGstin == null || rawGstin.isBlank()) {
				return null;
			}
			String cleaned = rawGstin.trim().toUpperCase();
			if (!GSTIN_PATTERN.matcher(cleaned).matches()) {
				throw new BadRequestException("INVALID_GSTIN", "GSTIN format is invalid");
			}
			return cleaned;
		}
		if (rawGstin == null || rawGstin.isBlank()) {
			throw new BadRequestException("GSTIN_REQUIRED", "GSTIN is required when property is GST-registered");
		}
		String cleaned = rawGstin.trim().toUpperCase(Locale.ROOT);
		if (!GSTIN_PATTERN.matcher(cleaned).matches()) {
			throw new BadRequestException("INVALID_GSTIN", "GSTIN format is invalid");
		}
		return cleaned;
	}

	private static void applyFields(PropertyEntity entity, PropertyUpsertRequest req, String slug, String gstin) {
		entity.setOwnerId(req.ownerId());
		entity.setName(req.name().trim());
		entity.setSlug(slug);
		entity.setCity(req.city().trim());
		entity.setState(req.state().trim());
		entity.setAddress(req.address().trim());
		entity.setLatitude(req.latitude());
		entity.setLongitude(req.longitude());
		entity.setGstRegistered(req.gstRegistered());
		entity.setGstin(gstin);
		entity.setCommissionPct(req.commissionPct().setScale(2, RoundingMode.HALF_UP));
		entity.setSecurityDepositDefault(req.securityDepositDefault().setScale(2, RoundingMode.HALF_UP));
		entity.setAmenities(req.amenities() != null ? new ArrayList<>(req.amenities()) : new ArrayList<>());
		entity.setPolicies(req.policies() != null ? new HashMap<>(req.policies()) : new HashMap<>());
	}
}
