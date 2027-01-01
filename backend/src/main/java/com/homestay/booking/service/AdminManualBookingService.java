package com.homestay.booking.service;

import com.homestay.booking.dto.AdminBookingSummaryResponse;
import com.homestay.booking.dto.AdminManualBookingRequest;
import com.homestay.booking.dto.BookingHoldRequest;
import com.homestay.booking.dto.BookingHoldResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.AuthService;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.enums.OutboxStatus;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;

@Service
public class AdminManualBookingService {

	private final UserRepository userRepository;
	private final BookingRepository bookingRepository;
	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final BookingHoldService holdService;
	private final OutboxEventRepository outboxRepository;
	private final TransactionTemplate transactionTemplate;
	private final AdminAuditLogger auditLogger;

	public AdminManualBookingService(
			UserRepository userRepository,
			BookingRepository bookingRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			BookingHoldService holdService,
			OutboxEventRepository outboxRepository,
			TransactionTemplate transactionTemplate,
			AdminAuditLogger auditLogger) {
		this.userRepository = userRepository;
		this.bookingRepository = bookingRepository;
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.holdService = holdService;
		this.outboxRepository = outboxRepository;
		this.transactionTemplate = transactionTemplate;
		this.auditLogger = auditLogger;
	}

	public BookingHoldResponse createManualWhatsappBooking(AdminManualBookingRequest req, UUID actorUserId) {
		String normalizedPhone = AuthService.normalizePhone(req.guestPhone());
		UserEntity guest = userRepository.findByPhone(normalizedPhone).orElseGet(() -> {
			UserEntity created = new UserEntity();
			created.setPhone(normalizedPhone);
			created.setFullName(req.guestName() != null && !req.guestName().isBlank()
					? req.guestName().trim()
					: "Guest " + normalizedPhone.substring(Math.max(0, normalizedPhone.length() - 4)));
			created.setEmail(req.guestEmail() != null && !req.guestEmail().isBlank() ? req.guestEmail().trim() : null);
			created.setRole(UserRole.GUEST);
			created.setActive(true);
			return userRepository.save(created);
		});

		BookingHoldRequest holdReq = new BookingHoldRequest(
				req.unitId(),
				req.checkIn(),
				req.checkOut(),
				req.adults(),
				req.children(),
				req.pets(),
				req.mealPlanId(),
				req.couponCode(),
				null,
				null,
				req.guestState());

		String idempotencyKey = "wa-admin-" + UUID.randomUUID();
		BookingHoldResponse response = transactionTemplate.execute(status -> {
			BookingHoldResponse hold = holdService.createWhatsappHold(
					holdReq, idempotencyKey, guest.getId(), req.holdTtlMinutes()).response();
			BookingEntity booking = bookingRepository.findById(hold.bookingId()).orElseThrow();
			String propertyName = propertyRepository.findById(booking.getPropertyId())
					.map(PropertyEntity::getName)
					.orElse("Villa");

			Map<String, Object> payload = new LinkedHashMap<>();
			payload.put("bookingCode", hold.bookingCode());
			payload.put("propertyName", propertyName);
			payload.put("guestPhone", guest.getPhone());
			if (guest.getEmail() != null) {
				payload.put("guestEmail", guest.getEmail());
			}
			payload.put("holdTtlMinutes", hold.holdTtlMinutes());
			if (hold.paymentLinkUrl() != null && !hold.paymentLinkUrl().isBlank()) {
				payload.put("paymentLinkUrl", hold.paymentLinkUrl());
			}
			payload.put("totalPayable", hold.totalPayable());

			OutboxEventEntity outbox = new OutboxEventEntity();
			outbox.setAggregateType("BOOKING");
			outbox.setAggregateId(hold.bookingId());
			outbox.setEventType("WHATSAPP_PAYMENT_LINK_CREATED");
			outbox.setPayload(payload);
			outbox.setStatus(OutboxStatus.PENDING);
			outboxRepository.save(outbox);
			return hold;
		});

		auditLogger.logMutation(actorUserId, "MANUAL_BOOKING_CREATE", "BOOKING", response.bookingId());
		return response;
	}

	@Transactional(readOnly = true)
	public List<AdminBookingSummaryResponse> listBookings(UUID propertyId, BookingStatus statusFilter) {
		List<BookingEntity> raw = propertyId != null
				? bookingRepository.findByPropertyIdOrderByCreatedAtDesc(propertyId)
				: bookingRepository.findAllByOrderByCreatedAtDesc();

		List<BookingEntity> filtered = statusFilter != null
				? raw.stream().filter(b -> b.getStatus() == statusFilter).toList()
				: raw;

		if (filtered.isEmpty()) {
			return List.of();
		}

		List<UUID> propIds = filtered.stream().map(BookingEntity::getPropertyId).distinct().toList();
		Map<UUID, PropertyEntity> propMap = propertyRepository.findAllById(propIds).stream()
				.collect(Collectors.toMap(PropertyEntity::getId, Function.identity()));

		List<UUID> unitIds = filtered.stream().map(BookingEntity::getUnitId).distinct().toList();
		Map<UUID, UnitEntity> unitMap = unitRepository.findAllById(unitIds).stream()
				.collect(Collectors.toMap(UnitEntity::getId, Function.identity()));

		List<UUID> guestIds = filtered.stream().map(BookingEntity::getGuestId).distinct().toList();
		Map<UUID, UserEntity> guestMap = userRepository.findAllById(guestIds).stream()
				.collect(Collectors.toMap(UserEntity::getId, Function.identity()));

		return filtered.stream().map(b -> {
			PropertyEntity prop = propMap.get(b.getPropertyId());
			UnitEntity unit = unitMap.get(b.getUnitId());
			UserEntity guest = guestMap.get(b.getGuestId());
			return new AdminBookingSummaryResponse(
					b.getId(),
					b.getBookingCode(),
					b.getPropertyId(),
					prop != null ? prop.getName() : "Property",
					b.getUnitId(),
					unit != null ? unit.getName() : "Unit",
					guest != null ? guest.getFullName() : "Guest",
					guest != null ? guest.getPhone() : "",
					b.getCheckIn(),
					b.getCheckOut(),
					b.getStatus(),
					b.getSource(),
					b.getHoldTtlMinutes(),
					b.getTotalPayable(),
					b.getPaymentLinkUrl(),
					b.getExpiresAt(),
					b.getCreatedAt(),
					b.getOfflinePaymentReference());
		}).toList();
	}
}
