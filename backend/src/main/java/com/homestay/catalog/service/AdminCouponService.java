package com.homestay.catalog.service;

import com.homestay.catalog.dto.CouponResponse;
import com.homestay.catalog.dto.CouponUpsertRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ResourceNotFoundException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.repository.CouponRepository;

@Service
public class AdminCouponService {

	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100.00");
	private final CouponRepository couponRepository;
	private final AdminAuditLogger auditLogger;

	public AdminCouponService(CouponRepository couponRepository, AdminAuditLogger auditLogger) {
		this.couponRepository = couponRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<CouponResponse> listAll() {
		return couponRepository.findAll().stream().map(CouponResponse::from).toList();
	}

	@Transactional
	public CouponResponse create(CouponUpsertRequest request, UUID actorUserId) {
		String code = normalizeCode(request.code());
		validateCoupon(request);
		if (couponRepository.existsByCodeIgnoreCase(code)) {
			throw new ConflictException("COUPON_CODE_EXISTS", "Coupon code already exists");
		}
		CouponEntity entity = new CouponEntity();
		applyFields(entity, request, code);
		CouponEntity saved = couponRepository.save(entity);
		auditLogger.logMutation(actorUserId, "CREATE", "COUPON", saved.getId());
		return CouponResponse.from(saved);
	}

	@Transactional
	public CouponResponse update(UUID couponId, CouponUpsertRequest request, UUID actorUserId) {
		CouponEntity entity = couponRepository.findById(couponId)
				.orElseThrow(() -> new ResourceNotFoundException("COUPON_NOT_FOUND", "Coupon not found"));
		String code = normalizeCode(request.code());
		validateCoupon(request);
		if (request.usageLimit() != null && request.usageLimit() < entity.getUsedCount()) {
			throw new BadRequestException("INVALID_USAGE_LIMIT",
					"usageLimit cannot be lower than current usedCount (" + entity.getUsedCount() + ")");
		}
		if (couponRepository.existsByCodeIgnoreCaseAndIdNot(code, couponId)) {
			throw new ConflictException("COUPON_CODE_EXISTS", "Coupon code already exists");
		}
		applyFields(entity, request, code);
		CouponEntity saved = couponRepository.save(entity);
		auditLogger.logMutation(actorUserId, "UPDATE", "COUPON", saved.getId());
		return CouponResponse.from(saved);
	}

	@Transactional
	public CouponResponse setActive(UUID couponId, boolean active, UUID actorUserId) {
		CouponEntity entity = couponRepository.findById(couponId)
				.orElseThrow(() -> new ResourceNotFoundException("COUPON_NOT_FOUND", "Coupon not found"));
		entity.setActive(active);
		CouponEntity saved = couponRepository.save(entity);
		auditLogger.logMutation(actorUserId, active ? "ACTIVATE" : "DEACTIVATE", "COUPON", saved.getId());
		return CouponResponse.from(saved);
	}

	private static String normalizeCode(String rawCode) {
		return rawCode.trim().toUpperCase(Locale.ROOT);
	}

	private static void validateCoupon(CouponUpsertRequest req) {
		if (!req.validUntil().isAfter(req.validFrom())) {
			throw new BadRequestException("INVALID_COUPON_DATES", "validUntil must be strictly after validFrom");
		}
		if (req.discountType() == DiscountType.PERCENTAGE && req.discountValue().compareTo(ONE_HUNDRED) > 0) {
			throw new BadRequestException("INVALID_PERCENTAGE_DISCOUNT",
					"Percentage discount cannot exceed 100.00");
		}
		if (req.discountType() == DiscountType.FLAT && req.maxDiscount() != null) {
			throw new BadRequestException("INVALID_MAX_DISCOUNT",
					"maxDiscount is only applicable to PERCENTAGE coupons");
		}
	}

	private static void applyFields(CouponEntity entity, CouponUpsertRequest req, String code) {
		entity.setCode(code);
		entity.setDiscountType(req.discountType());
		entity.setDiscountValue(req.discountValue().setScale(2, RoundingMode.HALF_UP));
		entity.setMaxDiscount(req.maxDiscount() != null ? req.maxDiscount().setScale(2, RoundingMode.HALF_UP) : null);
		entity.setMinBookingValue(req.minBookingValue().setScale(2, RoundingMode.HALF_UP));
		entity.setValidFrom(req.validFrom());
		entity.setValidUntil(req.validUntil());
		entity.setUsageLimit(req.usageLimit());
	}
}
