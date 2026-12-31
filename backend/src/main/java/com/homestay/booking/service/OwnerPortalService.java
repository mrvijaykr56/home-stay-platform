package com.homestay.booking.service;

import com.homestay.booking.dto.OwnerBlockRequest;
import com.homestay.booking.dto.OwnerBlockResponse;
import com.homestay.booking.dto.OwnerCalendarResponse;
import com.homestay.booking.dto.OwnerDashboardResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.dto.UnitResponse;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.enums.LedgerEntryType;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.repository.PayoutLedgerRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;

@Service
public class OwnerPortalService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
	private static final BigDecimal ONE_HUNDRED = new BigDecimal("100.00");

	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final BookingRepository bookingRepository;
	private final AvailabilityBlockRepository blockRepository;
	private final PayoutLedgerRepository payoutLedgerRepository;
	private final UserRepository userRepository;
	private final LeafUnitResolver leafUnitResolver;
	private final AdminAuditLogger auditLogger;

	public OwnerPortalService(
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			BookingRepository bookingRepository,
			AvailabilityBlockRepository blockRepository,
			PayoutLedgerRepository payoutLedgerRepository,
			UserRepository userRepository,
			LeafUnitResolver leafUnitResolver,
			AdminAuditLogger auditLogger) {
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.bookingRepository = bookingRepository;
		this.blockRepository = blockRepository;
		this.payoutLedgerRepository = payoutLedgerRepository;
		this.userRepository = userRepository;
		this.leafUnitResolver = leafUnitResolver;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public OwnerDashboardResponse getDashboard(AuthenticatedUser actor) {
		String ownerName = userRepository.findById(actor.userId())
				.map(UserEntity::getFullName)
				.orElse("Property Owner");
		List<PropertyEntity> properties = propertyRepository.findByOwnerIdOrderByCreatedAtDesc(actor.userId());
		if (properties.isEmpty()) {
			return new OwnerDashboardResponse(ownerName, 0, ZERO, ZERO, ZERO, List.of(), List.of());
		}

		List<UUID> propertyIds = properties.stream().map(PropertyEntity::getId).toList();
		Map<UUID, PropertyEntity> propertyMap = properties.stream()
				.collect(Collectors.toMap(PropertyEntity::getId, Function.identity()));
		List<UnitEntity> allUnits = unitRepository.findByPropertyIdInAndActiveTrueOrderByUnitTypeAscNameAsc(propertyIds);
		Map<UUID, UnitEntity> unitMap = allUnits.stream()
				.collect(Collectors.toMap(UnitEntity::getId, Function.identity()));

		Map<UUID, Long> roomCountByProp = allUnits.stream()
				.filter(u -> u.getUnitType() == UnitType.ROOM)
				.collect(Collectors.groupingBy(UnitEntity::getPropertyId, Collectors.counting()));

		List<OwnerDashboardResponse.OwnerPropertySummary> propSummaries = properties.stream()
				.map(p -> new OwnerDashboardResponse.OwnerPropertySummary(
						p.getId(),
						p.getName(),
						p.getSlug(),
						p.getCity(),
						p.isGstRegistered(),
						p.isPublished(),
						roomCountByProp.getOrDefault(p.getId(), 0L).intValue()))
				.toList();

		LocalDate today = LocalDate.now(IST);
		LocalDate windowEnd = today.plusDays(30);
		List<UUID> roomUnitIds = allUnits.stream()
				.filter(u -> u.getUnitType() == UnitType.ROOM)
				.map(UnitEntity::getId)
				.toList();

		BigDecimal occupancyPct = ZERO;
		if (!roomUnitIds.isEmpty()) {
			List<AvailabilityBlockEntity> activeBlocks = blockRepository.findOverlappingBlocks(
					roomUnitIds, today, windowEnd);
			long occupiedNights = 0;
			for (AvailabilityBlockEntity block : activeBlocks) {
				if (block.getBlockType() == BlockType.BOOKING) {
					LocalDate start = block.getStayDates().startInclusive().isBefore(today)
							? today
							: block.getStayDates().startInclusive();
					LocalDate end = block.getStayDates().endExclusive().isAfter(windowEnd)
							? windowEnd
							: block.getStayDates().endExclusive();
					if (start.isBefore(end)) {
						occupiedNights += ChronoUnit.DAYS.between(start, end);
					}
				}
			}
			long totalCapacityNights = roomUnitIds.size() * 30L;
			if (totalCapacityNights > 0) {
				occupancyPct = BigDecimal.valueOf(occupiedNights)
						.multiply(ONE_HUNDRED)
						.divide(BigDecimal.valueOf(totalCapacityNights), 2, RoundingMode.HALF_UP);
			}
		}

		YearMonth currentMonth = YearMonth.now(IST);
		Instant monthStart = currentMonth.atDay(1).atStartOfDay(IST).toInstant();
		Instant yearStart = LocalDate.of(today.getYear(), 1, 1).atStartOfDay(IST).toInstant();

		List<PayoutLedgerEntity> ledger = payoutLedgerRepository.findByOwnerIdOrderByCreatedAtDesc(actor.userId());
		Map<UUID, BigDecimal> payoutByBooking = ledger.stream()
				.filter(e -> e.getEntryType() == LedgerEntryType.BOOKING)
				.collect(Collectors.toMap(PayoutLedgerEntity::getBookingId, PayoutLedgerEntity::getNetOwnerPayout, (a, b) -> a));
		BigDecimal mtdNet = ZERO;
		BigDecimal ytdNet = ZERO;
		for (PayoutLedgerEntity entry : ledger) {
			if (!entry.getCreatedAt().isBefore(yearStart)) {
				ytdNet = ytdNet.add(entry.getNetOwnerPayout());
				if (!entry.getCreatedAt().isBefore(monthStart)) {
					mtdNet = mtdNet.add(entry.getNetOwnerPayout());
				}
			}
		}

		List<BookingEntity> upcoming = bookingRepository.findByPropertyIdInAndStatusInOrderByCheckInAsc(
				propertyIds, List.of(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN))
				.stream()
				.filter(b -> !b.getCheckOut().isBefore(today))
				.limit(15)
				.toList();

		List<OwnerDashboardResponse.OwnerBookingSummary> upcomingSummaries = upcoming.stream()
				.map(b -> toBookingSummary(b, propertyMap, unitMap, payoutByBooking.getOrDefault(b.getId(), ZERO)))
				.toList();

		return new OwnerDashboardResponse(
				ownerName,
				properties.size(),
				occupancyPct,
				mtdNet.setScale(2, RoundingMode.HALF_UP),
				ytdNet.setScale(2, RoundingMode.HALF_UP),
				propSummaries,
				upcomingSummaries);
	}

	@Transactional(readOnly = true)
	public OwnerCalendarResponse getCalendar(UUID propertyId, String monthParam, AuthenticatedUser actor) {
		PropertyEntity property = resolveOwnedProperty(propertyId, actor);
		YearMonth month = parseMonthOrCurrent(monthParam);
		LocalDate from = month.atDay(1);
		LocalDate toExclusive = month.plusMonths(1).atDay(1);

		List<UnitEntity> units = unitRepository.findByPropertyIdOrderByUnitTypeAscNameAsc(property.getId());
		Map<UUID, UnitEntity> unitMap = units.stream().collect(Collectors.toMap(UnitEntity::getId, Function.identity()));
		List<UUID> unitIds = units.stream().map(UnitEntity::getId).toList();

		List<OwnerBlockResponse> blocks = unitIds.isEmpty()
				? List.of()
				: blockRepository.findOverlappingBlocks(unitIds, from, toExclusive).stream()
						.map(b -> toBlockResponse(b, unitMap))
						.toList();

		Map<UUID, BigDecimal> payoutByBooking = payoutLedgerRepository
				.findByOwnerIdOrderByCreatedAtDesc(property.getOwnerId()).stream()
				.filter(e -> e.getEntryType() == LedgerEntryType.BOOKING)
				.collect(Collectors.toMap(PayoutLedgerEntity::getBookingId, PayoutLedgerEntity::getNetOwnerPayout, (a, b) -> a));

		Map<UUID, PropertyEntity> propMap = Map.of(property.getId(), property);
		Instant now = Instant.now();
		List<OwnerDashboardResponse.OwnerBookingSummary> bookings = bookingRepository
				.findByPropertyIdInAndStatusInOrderByCheckInAsc(
						List.of(property.getId()),
						List.of(BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN))
				.stream()
				.filter(b -> b.getStatus() != BookingStatus.PENDING || (b.getExpiresAt() != null && b.getExpiresAt().isAfter(now)))
				.filter(b -> b.getCheckOut().isAfter(from) && b.getCheckIn().isBefore(toExclusive))
				.map(b -> toBookingSummary(b, propMap, unitMap, payoutByBooking.getOrDefault(b.getId(), ZERO)))
				.toList();

		return new OwnerCalendarResponse(
				property.getId(),
				property.getName(),
				month.toString(),
				units.stream().map(UnitResponse::from).toList(),
				blocks,
				bookings);
	}

	@Transactional
	public List<OwnerBlockResponse> createOwnerBlock(OwnerBlockRequest request, AuthenticatedUser actor) {
		if (request.startDate() == null || request.endDate() == null
				|| !request.startDate().isBefore(request.endDate())) {
			throw new BadRequestException("INVALID_DATE_RANGE", "startDate must be strictly before endDate");
		}
		if (request.startDate().isBefore(LocalDate.now(IST))) {
			throw new BadRequestException("PAST_DATE_NOT_ALLOWED", "startDate cannot be in the past");
		}

		UnitEntity unit = unitRepository.findById(request.unitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		if (!unit.isActive()) {
			throw new BadRequestException("UNIT_INACTIVE", "Cannot block an inactive unit");
		}
		PropertyEntity property = resolveOwnedProperty(unit.getPropertyId(), actor);

		LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(unit);
		List<UnitEntity> lockedRooms = unitRepository.lockUnitsByIdsOrderByIdAsc(resolved.leafRoomIdsAsc());
		Map<UUID, UnitEntity> lockedRoomMap = lockedRooms.stream()
				.collect(Collectors.toMap(UnitEntity::getId, Function.identity()));

		if (blockRepository.existsOverlappingBlock(
				resolved.leafRoomIdsAsc(), request.startDate(), request.endDate())) {
			throw new ConflictException("DATES_ALREADY_BLOCKED",
					"Selected dates overlap with an existing booking or block");
		}
		if (bookingRepository.existsActiveOverlappingHold(
				resolved.relatedBookingUnitIds(), request.startDate(), request.endDate())) {
			throw new ConflictException("DATES_HELD_IN_CHECKOUT",
					"Selected dates are currently held in an active guest checkout");
		}

		LocalDateRange stayDates = new LocalDateRange(request.startDate(), request.endDate());
		String cleanReason = request.reason() != null && !request.reason().isBlank()
				? request.reason().trim()
				: "Owner personal stay";

		List<OwnerBlockResponse> created = new ArrayList<>();
		for (UUID leafRoomId : resolved.leafRoomIdsAsc()) {
			AvailabilityBlockEntity block = new AvailabilityBlockEntity();
			block.setUnitId(leafRoomId);
			block.setStayDates(stayDates);
			block.setBlockType(BlockType.OWNER_BLOCK);
			block.setReason(cleanReason);
			AvailabilityBlockEntity saved = blockRepository.save(block);
			UnitEntity roomEntity = lockedRoomMap.getOrDefault(leafRoomId, unit);
			created.add(new OwnerBlockResponse(
					saved.getId(),
					saved.getUnitId(),
					roomEntity.getName(),
					saved.getStayDates().startInclusive(),
					saved.getStayDates().endExclusive(),
					saved.getBlockType(),
					saved.getReason(),
					saved.getCreatedAt()));
		}

		auditLogger.logMutation(actor.userId(), "OWNER_BLOCK_CREATE", "PROPERTY", property.getId());
		return created;
	}

	@Transactional
	public void deleteOwnerBlock(UUID blockId, AuthenticatedUser actor) {
		AvailabilityBlockEntity block = blockRepository.findById(blockId)
				.orElseThrow(() -> new ResourceNotFoundException("BLOCK_NOT_FOUND", "Availability block not found"));
		if (block.getBlockType() != BlockType.OWNER_BLOCK) {
			throw new BadRequestException("CANNOT_DELETE_NON_OWNER_BLOCK",
					"Only OWNER_BLOCK entries can be removed from the owner portal");
		}
		UnitEntity unit = unitRepository.findById(block.getUnitId())
				.orElseThrow(() -> new ResourceNotFoundException("UNIT_NOT_FOUND", "Unit not found"));
		resolveOwnedProperty(unit.getPropertyId(), actor);

		blockRepository.delete(block);
		auditLogger.logMutation(actor.userId(), "OWNER_BLOCK_DELETE", "AVAILABILITY_BLOCK", blockId);
	}

	private PropertyEntity resolveOwnedProperty(UUID propertyId, AuthenticatedUser actor) {
		PropertyEntity property = propertyRepository.findById(propertyId)
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));
		if (actor.role() != UserRole.ADMIN && !property.getOwnerId().equals(actor.userId())) {
			throw new ForbiddenException("OWNER_ACCESS_DENIED",
					"You are not authorized to access another homeowner's property");
		}
		return property;
	}

	private static OwnerBlockResponse toBlockResponse(AvailabilityBlockEntity block, Map<UUID, UnitEntity> unitMap) {
		UnitEntity unit = unitMap.get(block.getUnitId());
		return new OwnerBlockResponse(
				block.getId(),
				block.getUnitId(),
				unit != null ? unit.getName() : "Unit",
				block.getStayDates().startInclusive(),
				block.getStayDates().endExclusive(),
				block.getBlockType(),
				block.getReason(),
				block.getCreatedAt());
	}

	private static OwnerDashboardResponse.OwnerBookingSummary toBookingSummary(
			BookingEntity booking,
			Map<UUID, PropertyEntity> propMap,
			Map<UUID, UnitEntity> unitMap,
			BigDecimal netPayout) {
		PropertyEntity prop = propMap.get(booking.getPropertyId());
		UnitEntity unit = unitMap.get(booking.getUnitId());
		return new OwnerDashboardResponse.OwnerBookingSummary(
				booking.getBookingCode(),
				booking.getPropertyId(),
				prop != null ? prop.getName() : "Property",
				booking.getUnitId(),
				unit != null ? unit.getName() : "Unit",
				booking.getCheckIn(),
				booking.getCheckOut(),
				booking.getAdults() + booking.getChildren(),
				booking.getStatus(),
				booking.getSource(),
				netPayout);
	}

	public static YearMonth parseMonthOrCurrent(String monthParam) {
		if (monthParam == null || monthParam.isBlank()) {
			return YearMonth.now(IST);
		}
		try {
			return YearMonth.parse(monthParam.trim());
		}
		catch (RuntimeException ex) {
			throw new BadRequestException("INVALID_MONTH", "month parameter must be formatted as YYYY-MM");
		}
	}
}
