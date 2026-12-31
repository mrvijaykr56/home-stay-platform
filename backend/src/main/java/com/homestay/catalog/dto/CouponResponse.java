package com.homestay.catalog.dto;

import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.enums.DiscountType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record CouponResponse(
		UUID id,
		String code,
		DiscountType discountType,
		BigDecimal discountValue,
		BigDecimal maxDiscount,
		BigDecimal minBookingValue,
		Instant validFrom,
		Instant validUntil,
		Integer usageLimit,
		int usedCount,
		boolean active
) {
	public static CouponResponse from(CouponEntity e) {
		return new CouponResponse(
				e.getId(),
				e.getCode(),
				e.getDiscountType(),
				e.getDiscountValue(),
				e.getMaxDiscount(),
				e.getMinBookingValue(),
				e.getValidFrom(),
				e.getValidUntil(),
				e.getUsageLimit(),
				e.getUsedCount(),
				e.isActive());
	}
}
