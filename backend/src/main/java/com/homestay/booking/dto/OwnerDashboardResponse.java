package com.homestay.booking.dto;

import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record OwnerDashboardResponse(
		String ownerName,
		int propertyCount,
		BigDecimal occupancyPct,
		BigDecimal mtdNetPayout,
		BigDecimal ytdNetPayout,
		List<OwnerPropertySummary> properties,
		List<OwnerBookingSummary> upcomingCheckIns) {

	public record OwnerPropertySummary(
			UUID id,
			String name,
			String slug,
			String city,
			boolean gstRegistered,
			boolean published,
			int roomCount) {
	}

	public record OwnerBookingSummary(
			String bookingCode,
			UUID propertyId,
			String propertyName,
			UUID unitId,
			String unitName,
			LocalDate checkIn,
			LocalDate checkOut,
			int guests,
			BookingStatus status,
			BookingSource source,
			BigDecimal netAmount) {
		public OwnerBookingSummary(
				String bookingCode,
				UUID propertyId,
				String propertyName,
				UUID unitId,
				String unitName,
				LocalDate checkIn,
				LocalDate checkOut,
				int guests,
				BookingStatus status,
				BigDecimal netAmount) {
			this(bookingCode, propertyId, propertyName, unitId, unitName, checkIn, checkOut,
					guests, status, BookingSource.DIRECT, netAmount);
		}
	}
}
