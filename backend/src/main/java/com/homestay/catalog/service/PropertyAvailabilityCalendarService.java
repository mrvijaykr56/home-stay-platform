package com.homestay.catalog.service;

import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.LeafUnitResolver;
import com.homestay.catalog.dto.AvailabilityDayResponse;
import com.homestay.catalog.dto.PropertyAvailabilityCalendarResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.dto.NightlyRateBreakdown;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.service.PricingService;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Projects day-by-day Leaf-Unit availability, seasonal nightly tariffs, and minimum-night rules
 * so guest calendars visually mark unavailable stay dates and price hints before quote creation.
 */
@Service
public class PropertyAvailabilityCalendarService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final int DEFAULT_DAYS = 62;
	private static final int MAX_DAYS = 93;

	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final LeafUnitResolver leafUnitResolver;
	private final AvailabilityBlockRepository blockRepository;
	private final BookingRepository bookingRepository;
	private final PricingOverrideRepository overrideRepository;
	private final PricingService pricingService;

	public PropertyAvailabilityCalendarService(
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			LeafUnitResolver leafUnitResolver,
			AvailabilityBlockRepository blockRepository,
			BookingRepository bookingRepository,
			PricingOverrideRepository overrideRepository,
			PricingService pricingService) {
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.leafUnitResolver = leafUnitResolver;
		this.blockRepository = blockRepository;
		this.bookingRepository = bookingRepository;
		this.overrideRepository = overrideRepository;
		this.pricingService = pricingService;
	}

	@Transactional(readOnly = true)
	public PropertyAvailabilityCalendarResponse getCalendar(
			String slug,
			UUID unitId,
			LocalDate fromDate,
			Integer requestedDays) {
		LocalDate start = fromDate != null ? fromDate : LocalDate.now(IST);
		int daysCount = requestedDays != null ? requestedDays : DEFAULT_DAYS;
		if (daysCount < 1 || daysCount > MAX_DAYS) {
			throw new BadRequestException("INVALID_CALENDAR_RANGE", "days must be between 1 and " + MAX_DAYS);
		}
		LocalDate todayIst = LocalDate.now(IST);
		if (start.isBefore(todayIst.minusDays(1))) {
			start = todayIst;
		}
		LocalDate endExclusive = start.plusDays(daysCount);

		PropertyEntity property = propertyRepository
				.findBySlugAndPublishedTrue(slug.trim().toLowerCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Published property not found"));

		List<UnitEntity> activeUnits = unitRepository
				.findByPropertyIdAndActiveTrueOrderByUnitTypeAscNameAsc(property.getId());
		if (activeUnits.isEmpty()) {
			throw new ResourceNotFoundException("UNIT_NOT_FOUND", "No active units configured for property");
		}

		UnitEntity targetUnit;
		if (unitId != null) {
			targetUnit = activeUnits.stream()
					.filter(u -> u.getId().equals(unitId))
					.findFirst()
					.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found on property"));
		} else {
			targetUnit = activeUnits.stream()
					.filter(u -> u.getUnitType() == UnitType.ENTIRE_VILLA)
					.findFirst()
					.orElse(activeUnits.get(0));
		}

		LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(targetUnit);
		List<AvailabilityBlockEntity> blocks = blockRepository.findOverlappingBlocks(
				resolved.leafRoomIdsAsc(), start, endExclusive);
		List<BookingEntity> activeHolds = bookingRepository.findActiveHoldsOverlappingRange(
				resolved.relatedBookingUnitIds(), start, endExclusive);
		List<PricingOverrideEntity> overrides = overrideRepository.findOverlappingOverrides(
				targetUnit.getId(), start, endExclusive);

		List<AvailabilityDayResponse> days = new ArrayList<>(daysCount);
		for (int i = 0; i < daysCount; i++) {
			LocalDate day = start.plusDays(i);
			boolean occupiedByBlock = false;
			for (AvailabilityBlockEntity block : blocks) {
				if (!day.isBefore(block.getStayDates().startInclusive())
						&& day.isBefore(block.getStayDates().endExclusive())) {
					occupiedByBlock = true;
					break;
				}
			}
			boolean occupiedByHold = false;
			if (!occupiedByBlock) {
				for (BookingEntity hold : activeHolds) {
					if (!day.isBefore(hold.getCheckIn()) && day.isBefore(hold.getCheckOut())) {
						occupiedByHold = true;
						break;
					}
				}
			}

			boolean available = !day.isBefore(todayIst) && !occupiedByBlock && !occupiedByHold;
			NightlyRateBreakdown rate = pricingService.previewNightlyRate(targetUnit, overrides, day);
			int minNights = 1;
			for (PricingOverrideEntity override : overrides) {
				if (!day.isBefore(override.getOverrideDates().startInclusive())
						&& day.isBefore(override.getOverrideDates().endExclusive())) {
					minNights = Math.max(minNights, override.getMinNights());
				}
			}
			days.add(new AvailabilityDayResponse(day, available, rate.rate(), minNights, rate.rateSource()));
		}

		return new PropertyAvailabilityCalendarResponse(
				targetUnit.getId(),
				targetUnit.getName(),
				targetUnit.getUnitType(),
				"INR",
				days);
	}
}
