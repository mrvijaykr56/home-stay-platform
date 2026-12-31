package com.homestay.catalog.dto;

import com.homestay.catalog.enums.DiscountType;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;

public record CouponUpsertRequest(
		@NotBlank(message = "Coupon code is required")
		@Size(max = 40)
		String code,

		@NotNull(message = "Discount type is required")
		DiscountType discountType,

		@NotNull(message = "Discount value is required")
		@DecimalMin("0.01")
		@DecimalMax("99999999.99")
		BigDecimal discountValue,

		@DecimalMin("0.01")
		@DecimalMax("99999999.99")
		BigDecimal maxDiscount,

		@NotNull
		@DecimalMin("0.00")
		@DecimalMax("99999999.99")
		BigDecimal minBookingValue,

		@NotNull(message = "Valid-from timestamp is required")
		Instant validFrom,

		@NotNull(message = "Valid-until timestamp is required")
		Instant validUntil,

		@Min(1)
		Integer usageLimit
) {
}
