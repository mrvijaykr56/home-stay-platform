package com.homestay.ops.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.AuthService;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.notification.entity.OutboxEventEntity;
import com.homestay.notification.repository.OutboxEventRepository;
import com.homestay.notification.enums.OutboxStatus;
import com.homestay.ops.dto.GuestKycResponse;
import com.homestay.ops.dto.OpsBookingDetailResponse;
import com.homestay.ops.dto.OpsCaretakerAssignmentRequest;
import com.homestay.ops.dto.OpsCaretakerAssignmentResponse;
import com.homestay.ops.dto.OpsCheckoutRequest;
import com.homestay.ops.dto.OpsInspectionPhotoResponse;
import com.homestay.ops.dto.OpsSignedUrlResponse;
import com.homestay.ops.dto.OpsTodayResponse;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.ops.entity.BookingInspectionPhotoEntity;
import com.homestay.ops.entity.GuestKycEntity;
import com.homestay.ops.entity.PropertyCaretakerEntity;
import com.homestay.ops.entity.PropertyCaretakerId;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.BookingInspectionPhotoRepository;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.repository.PropertyCaretakerRepository;

@Service
public class OpsService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final Duration KYC_SIGNED_URL_TTL = Duration.ofMinutes(5);
	private static final long MAX_PHOTO_BYTES = 10L * 1024L * 1024L;

	private final PropertyCaretakerRepository caretakerRepository;
	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final MealPlanRepository mealPlanRepository;
	private final BookingRepository bookingRepository;
	private final GuestKycRepository kycRepository;
	private final BookingInspectionPhotoRepository inspectionPhotoRepository;
	private final GuestKycService guestKycService;
	private final UserRepository userRepository;
	private final ObjectStorageAdapter storageAdapter;
	private final OutboxEventRepository outboxRepository;
	private final AdminAuditLogger auditLogger;

	public OpsService(
			PropertyCaretakerRepository caretakerRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			MealPlanRepository mealPlanRepository,
			BookingRepository bookingRepository,
			GuestKycRepository kycRepository,
			GuestKycService guestKycService,
			UserRepository userRepository,
			ObjectStorageAdapter storageAdapter,
			OutboxEventRepository outboxRepository,
			AdminAuditLogger auditLogger) {
		this(caretakerRepository, propertyRepository, unitRepository, mealPlanRepository,
				bookingRepository, kycRepository, null, guestKycService, userRepository,
				storageAdapter, outboxRepository, auditLogger);
	}

	@Autowired
	public OpsService(
			PropertyCaretakerRepository caretakerRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			MealPlanRepository mealPlanRepository,
			BookingRepository bookingRepository,
			GuestKycRepository kycRepository,
			BookingInspectionPhotoRepository inspectionPhotoRepository,
			GuestKycService guestKycService,
			UserRepository userRepository,
			ObjectStorageAdapter storageAdapter,
			OutboxEventRepository outboxRepository,
			AdminAuditLogger auditLogger) {
		this.caretakerRepository = caretakerRepository;
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.mealPlanRepository = mealPlanRepository;
		this.bookingRepository = bookingRepository;
		this.kycRepository = kycRepository;
		this.inspectionPhotoRepository = inspectionPhotoRepository;
		this.guestKycService = guestKycService;
		this.userRepository = userRepository;
		this.storageAdapter = storageAdapter;
		this.outboxRepository = outboxRepository;
		this.auditLogger = auditLogger;
	}

	@Transactional
	public OpsCaretakerAssignmentResponse assignCaretaker(
			UUID propertyId,
			OpsCaretakerAssignmentRequest request,
			UUID actorAdminId) {
		propertyRepository.findById(propertyId)
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found"));

		String phone = AuthService.normalizePhone(request.caretakerPhone());
		UserEntity caretaker = userRepository.findByPhone(phone).orElseGet(() -> {
			UserEntity created = new UserEntity();
			created.setPhone(phone);
			created.setFullName(request.caretakerName() != null && !request.caretakerName().isBlank()
					? request.caretakerName().trim()
					: "Caretaker " + phone.substring(Math.max(0, phone.length() - 4)));
			created.setRole(UserRole.CARETAKER);
			created.setActive(true);
			return userRepository.save(created);
		});
		if (caretaker.getRole() == UserRole.GUEST) {
			caretaker.setRole(UserRole.CARETAKER);
			caretaker = userRepository.save(caretaker);
		}
		else if (caretaker.getRole() != UserRole.CARETAKER) {
			throw new ConflictException("ROLE_CONFLICT", "User holds role " + caretaker.getRole() + " and cannot be assigned as caretaker");
		}

		PropertyCaretakerEntity link = new PropertyCaretakerEntity();
		link.setId(new PropertyCaretakerId(propertyId, caretaker.getId()));
		PropertyCaretakerEntity saved = caretakerRepository.save(link);
		auditLogger.logMutation(actorAdminId, "ASSIGN_CARETAKER", "PROPERTY", propertyId);

		return new OpsCaretakerAssignmentResponse(
				propertyId,
				caretaker.getId(),
				caretaker.getFullName(),
				caretaker.getPhone(),
				saved.getAssignedAt());
	}

	@Transactional(readOnly = true)
	public List<OpsCaretakerAssignmentResponse> listCaretakers(UUID propertyId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
		List<PropertyCaretakerEntity> assignments = caretakerRepository.findByIdPropertyId(propertyId);
		if (assignments.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = assignments.stream().map(a -> a.getId().caretakerId()).distinct().toList();
		Map<UUID, UserEntity> users = userRepository.findAllById(ids).stream()
				.collect(Collectors.toMap(UserEntity::getId, Function.identity()));
		return assignments.stream().map(a -> {
			UserEntity u = users.get(a.getId().caretakerId());
			return new OpsCaretakerAssignmentResponse(
					propertyId,
					a.getId().caretakerId(),
					u != null ? u.getFullName() : "Caretaker",
					u != null ? u.getPhone() : "",
					a.getAssignedAt());
		}).toList();
	}

	@Transactional(readOnly = true)
	public OpsTodayResponse getTodayRoster(LocalDate requestedDate, UUID requestedPropertyId, AuthenticatedUser actor) {
		LocalDate targetDate = requestedDate != null ? requestedDate : LocalDate.now(IST);

		List<UUID> scopedPropertyIds;
		if (requestedPropertyId != null) {
			assertCaretakerAssigned(requestedPropertyId, actor);
			scopedPropertyIds = List.of(requestedPropertyId);
		}
		else if (actor.role() == UserRole.ADMIN) {
			scopedPropertyIds = propertyRepository.findAll().stream().map(PropertyEntity::getId).toList();
		}
		else {
			scopedPropertyIds = caretakerRepository.findByIdCaretakerId(actor.userId()).stream()
					.map(a -> a.getId().propertyId())
					.distinct()
					.toList();
		}

		if (scopedPropertyIds.isEmpty()) {
			return new OpsTodayResponse(
					targetDate,
					new OpsTodayResponse.MealHeadcountDto(0, 0, 0, 0, 0),
					List.of(),
					List.of());
		}

		List<BookingEntity> arrivals = bookingRepository.findByPropertyIdInAndCheckInAndStatusInOrderByBookingCodeAsc(
				scopedPropertyIds, targetDate, List.of(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN));
		List<BookingEntity> departures = bookingRepository.findByPropertyIdInAndCheckOutAndStatusInOrderByBookingCodeAsc(
				scopedPropertyIds, targetDate, List.of(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.COMPLETED));
		List<BookingEntity> activeOnDate = bookingRepository.findByPropertyIdInAndCheckInLessThanEqualAndCheckOutGreaterThanAndStatusIn(
				scopedPropertyIds, targetDate, targetDate, List.of(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN));

		Map<UUID, PropertyEntity> propMap = propertyRepository.findAllById(scopedPropertyIds).stream()
				.collect(Collectors.toMap(PropertyEntity::getId, Function.identity()));

		List<BookingEntity> combined = new java.util.ArrayList<>(arrivals.size() + departures.size());
		combined.addAll(arrivals);
		combined.addAll(departures);

		List<UUID> unitIds = combined.stream().map(BookingEntity::getUnitId).distinct().toList();
		Map<UUID, UnitEntity> unitMap = unitIds.isEmpty()
				? Map.of()
				: unitRepository.findAllById(unitIds).stream()
						.collect(Collectors.toMap(UnitEntity::getId, Function.identity()));

		List<UUID> guestIds = combined.stream().map(BookingEntity::getGuestId).distinct().toList();
		Map<UUID, UserEntity> guestMap = guestIds.isEmpty()
				? Map.of()
				: userRepository.findAllById(guestIds).stream()
						.collect(Collectors.toMap(UserEntity::getId, Function.identity()));

		List<UUID> mealPlanIds = combined.stream()
				.map(BookingEntity::getMealPlanId)
				.filter(java.util.Objects::nonNull)
				.distinct()
				.toList();
		Map<UUID, MealPlanEntity> mealMap = mealPlanIds.isEmpty()
				? Map.of()
				: mealPlanRepository.findAllById(mealPlanIds).stream()
						.collect(Collectors.toMap(MealPlanEntity::getId, Function.identity()));

		List<UUID> combinedBookingIds = combined.stream().map(BookingEntity::getId).distinct().toList();
		Map<UUID, List<GuestKycResponse>> kycsByBooking = combinedBookingIds.isEmpty()
				? Map.of()
				: kycRepository.findByBookingIdIn(combinedBookingIds).stream()
						.collect(Collectors.groupingBy(
								GuestKycEntity::getBookingId,
								Collectors.mapping(GuestKycResponse::from, Collectors.toList())));

		List<OpsTodayResponse.OpsBookingSummary> arrivalDtos = arrivals.stream()
				.map(b -> toSummary(b, propMap, unitMap, guestMap, mealMap, kycsByBooking))
				.toList();
		List<OpsTodayResponse.OpsBookingSummary> departureDtos = departures.stream()
				.map(b -> toSummary(b, propMap, unitMap, guestMap, mealMap, kycsByBooking))
				.toList();

		int vegAdults = 0;
		int nonVegAdults = 0;
		int jainAdults = 0;
		int children = 0;
		for (BookingEntity stay : activeOnDate) {
			if (stay.getMealPlanId() != null) {
				int splitSum = stay.getVegAdults() + stay.getNonVegAdults() + stay.getJainAdults();
				if (splitSum > 0) {
					vegAdults += stay.getVegAdults();
					nonVegAdults += stay.getNonVegAdults();
					jainAdults += stay.getJainAdults();
				}
				else {
					vegAdults += stay.getAdults();
				}
				children += stay.getChildren();
			}
		}
		int totalMeals = vegAdults + nonVegAdults + jainAdults + children;

		return new OpsTodayResponse(
				targetDate,
				new OpsTodayResponse.MealHeadcountDto(vegAdults, nonVegAdults, jainAdults, children, totalMeals),
				arrivalDtos,
				departureDtos);
	}

	@Transactional(readOnly = true)
	public OpsBookingDetailResponse getBookingDetail(String bookingCode, AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorizeBooking(bookingCode, actor);
		return toDetail(booking);
	}

	@Transactional
	public GuestKycResponse uploadKycForBooking(
			String bookingCode,
			String guestName,
			GuestIdType idType,
			boolean foreignNational,
			MultipartFile file,
			AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorizeBooking(bookingCode, actor);
		return guestKycService.uploadKycForAssignedStaff(booking, guestName, idType, foreignNational, file);
	}

	@Transactional(readOnly = true)
	public OpsSignedUrlResponse getKycSignedUrl(UUID kycId, AuthenticatedUser actor) {
		GuestKycEntity kyc = kycRepository.findById(kycId)
				.orElseThrow(() -> new ResourceNotFoundException("KYC_NOT_FOUND", "KYC record not found"));
		BookingEntity booking = bookingRepository.findById(kyc.getBookingId())
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		assertCaretakerAssigned(booking.getPropertyId(), actor);

		String url = storageAdapter.generatePrivateKycPresignedUrl(kyc.getDocumentR2Key(), KYC_SIGNED_URL_TTL);
		Instant expiresAt = Instant.now().plus(KYC_SIGNED_URL_TTL);
		auditLogger.logMutation(actor.userId(), "VIEW_KYC_SIGNED_URL", "GUEST_KYC", kycId);
		return new OpsSignedUrlResponse(
				kyc.getId(),
				booking.getBookingCode(),
				url,
				KYC_SIGNED_URL_TTL.toSeconds(),
				expiresAt);
	}

	@Transactional(readOnly = true)
	public OpsSignedUrlResponse getInspectionPhotoSignedUrl(UUID photoId, AuthenticatedUser actor) {
		if (inspectionPhotoRepository == null) {
			throw new ResourceNotFoundException("INSPECTION_PHOTO_NOT_FOUND", "Inspection photo not found");
		}
		BookingInspectionPhotoEntity photo = inspectionPhotoRepository.findById(photoId)
				.orElseThrow(() -> new ResourceNotFoundException("INSPECTION_PHOTO_NOT_FOUND",
						"Inspection photo not found"));
		BookingEntity booking = bookingRepository.findById(photo.getBookingId())
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		assertCaretakerAssigned(booking.getPropertyId(), actor);

		String url = storageAdapter.generatePrivateKycPresignedUrl(photo.getObjectKey(), KYC_SIGNED_URL_TTL);
		auditLogger.logMutation(actor.userId(), "VIEW_INSPECTION_PHOTO", "BOOKING_INSPECTION_PHOTO", photoId);
		return new OpsSignedUrlResponse(
				photo.getId(),
				booking.getBookingCode(),
				url,
				KYC_SIGNED_URL_TTL.toSeconds(),
				Instant.now().plus(KYC_SIGNED_URL_TTL));
	}

	@Transactional
	public GuestKycResponse verifyKyc(UUID kycId, AuthenticatedUser actor) {
		GuestKycEntity kyc = kycRepository.findById(kycId)
				.orElseThrow(() -> new ResourceNotFoundException("KYC_NOT_FOUND", "KYC record not found"));
		BookingEntity booking = bookingRepository.findById(kyc.getBookingId())
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		assertCaretakerAssigned(booking.getPropertyId(), actor);

		kyc.setVerifiedBy(actor.userId());
		kyc.setVerifiedAt(Instant.now());
		GuestKycEntity saved = kycRepository.save(kyc);
		auditLogger.logMutation(actor.userId(), "VERIFY_KYC", "GUEST_KYC", kycId);
		return GuestKycResponse.from(saved);
	}

	@Transactional
	public OpsBookingDetailResponse markCheckedIn(String bookingCode, AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorizeBookingForUpdate(bookingCode, actor);
		if (booking.getStatus() != BookingStatus.CONFIRMED) {
			throw new ConflictException("INVALID_CHECKIN_STATE",
					"Only CONFIRMED bookings can check in (current: " + booking.getStatus() + ")");
		}
		List<GuestKycEntity> kycs = kycRepository.findByBookingId(booking.getId());
		if (kycs.isEmpty() || kycs.stream().noneMatch(k -> k.getVerifiedAt() != null)) {
			throw new BadRequestException("KYC_REQUIRED_FOR_CHECKIN",
					"At least one verified government photo ID KYC record is required before check-in");
		}
		booking.setStatus(BookingStatus.CHECKED_IN);
		bookingRepository.save(booking);

		String propertyName = propertyRepository.findById(booking.getPropertyId())
				.map(PropertyEntity::getName).orElse("Villa");

		OutboxEventEntity outbox = new OutboxEventEntity();
		outbox.setAggregateType("OPS");
		outbox.setAggregateId(booking.getId());
		outbox.setEventType("CHECKIN_COMPLETED");
		outbox.setPayload(Map.of(
				"bookingCode", booking.getBookingCode(),
				"propertyName", propertyName));
		outbox.setStatus(OutboxStatus.PENDING);
		outboxRepository.save(outbox);

		auditLogger.logMutation(actor.userId(), "CHECKIN", "BOOKING", booking.getId());
		return toDetail(booking);
	}

	@Transactional
	public OpsBookingDetailResponse markCheckedOut(
			String bookingCode,
			OpsCheckoutRequest request,
			AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorizeBookingForUpdate(bookingCode, actor);
		if (booking.getStatus() != BookingStatus.CHECKED_IN) {
			throw new ConflictException("INVALID_CHECKOUT_STATE",
					"Booking " + booking.getBookingCode() + " must be CHECKED_IN before checkout (current: "
							+ booking.getStatus() + ")");
		}
		if (!request.roomCleaned() || !request.poolChecked() || !request.keysReturned()) {
			throw new BadRequestException("CHECKLIST_INCOMPLETE",
					"Room cleanup, pool check, and key return must all be completed before checkout");
		}
		if (request.damageReported() && (request.damageNotes() == null || request.damageNotes().isBlank())) {
			throw new BadRequestException("DAMAGE_NOTES_REQUIRED",
					"damageNotes are required when damageReported is true");
		}

		booking.setStatus(BookingStatus.COMPLETED);
		booking.setCheckoutLinenCount(request.linenCount());
		booking.setCheckoutDamageReported(request.damageReported());
		booking.setCheckoutDamageNotes(request.damageNotes() != null ? request.damageNotes().trim() : null);
		booking.setCheckedOutAt(Instant.now());
		bookingRepository.save(booking);

		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("bookingCode", booking.getBookingCode());
		payload.put("linenCount", request.linenCount());
		payload.put("damageReported", request.damageReported());
		payload.put("damageNotes", request.damageNotes() != null ? request.damageNotes().trim() : "");

		OutboxEventEntity outbox = new OutboxEventEntity();
		outbox.setAggregateType("OPS");
		outbox.setAggregateId(booking.getId());
		outbox.setEventType("CHECKOUT_COMPLETED");
		outbox.setPayload(payload);
		outbox.setStatus(OutboxStatus.PENDING);
		outboxRepository.save(outbox);

		auditLogger.logMutation(actor.userId(), "CHECKOUT_COMPLETE", "BOOKING", booking.getId());
		return toDetail(booking);
	}

	@Transactional
	public OpsInspectionPhotoResponse uploadInspectionPhoto(
			String bookingCode,
			MultipartFile file,
			AuthenticatedUser actor) {
		BookingEntity booking = findAndAuthorizeBooking(bookingCode, actor);
		if (booking.getStatus() == BookingStatus.CANCELLED
				|| booking.getStatus() == BookingStatus.EXPIRED
				|| booking.getStatus() == BookingStatus.PENDING) {
			throw new BadRequestException("INVALID_INSPECTION_STATE",
					"Inspection photos cannot be uploaded for " + booking.getStatus() + " bookings");
		}
		if (file == null || file.isEmpty()) {
			throw new BadRequestException("EMPTY_INSPECTION_FILE", "Inspection photo must not be empty");
		}
		if (file.getSize() > MAX_PHOTO_BYTES) {
			throw new BadRequestException("FILE_TOO_LARGE", "Inspection photo exceeds 10MB");
		}
		byte[] bytes;
		try {
			bytes = file.getBytes();
		}
		catch (IOException ex) {
			throw new BadRequestException("UNREADABLE_FILE", "Failed reading inspection photo bytes");
		}
		GuestKycService.DetectedKycFormat format = GuestKycService.detectFormat(bytes);
		if ("pdf".equals(format.ext())) {
			throw new BadRequestException("UNSUPPORTED_INSPECTION_PHOTO",
					"Inspection photos must be JPEG, PNG, or WebP images (PDF not allowed)");
		}
		String objectKey = "inspections/" + booking.getId() + "/" + UUID.randomUUID() + "." + format.ext();
		storageAdapter.uploadPrivateKyc(objectKey, bytes, format.contentType());
		UUID photoId = null;
		Instant uploadedAt = Instant.now();
		if (inspectionPhotoRepository != null) {
			BookingInspectionPhotoEntity photo = new BookingInspectionPhotoEntity();
			photo.setBookingId(booking.getId());
			photo.setObjectKey(objectKey);
			photo.setUploadedBy(actor.userId());
			BookingInspectionPhotoEntity savedPhoto = inspectionPhotoRepository.save(photo);
			if (savedPhoto != null) {
				photoId = savedPhoto.getId();
				if (savedPhoto.getCreatedAt() != null) {
					uploadedAt = savedPhoto.getCreatedAt();
				}
			}
		}
		auditLogger.logMutation(actor.userId(), "INSPECTION_PHOTO", "BOOKING", booking.getId());
		return new OpsInspectionPhotoResponse(photoId, booking.getBookingCode(), objectKey, uploadedAt);
	}

	private BookingEntity findAndAuthorizeBooking(String bookingCode, AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCode(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		assertCaretakerAssigned(booking.getPropertyId(), actor);
		return booking;
	}

	private BookingEntity findAndAuthorizeBookingForUpdate(String bookingCode, AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCodeForUpdate(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		assertCaretakerAssigned(booking.getPropertyId(), actor);
		return booking;
	}

	private void assertCaretakerAssigned(UUID propertyId, AuthenticatedUser actor) {
		if (actor.role() == UserRole.ADMIN) {
			return;
		}
		if (actor.role() != UserRole.CARETAKER
				|| !caretakerRepository.existsByIdPropertyIdAndIdCaretakerId(propertyId, actor.userId())) {
			throw new ForbiddenException("OPS_ACCESS_DENIED",
					"Caretaker is not assigned to this property");
		}
	}

	private OpsTodayResponse.OpsBookingSummary toSummary(
			BookingEntity b,
			Map<UUID, PropertyEntity> propMap,
			Map<UUID, UnitEntity> unitMap,
			Map<UUID, UserEntity> guestMap,
			Map<UUID, MealPlanEntity> mealMap,
			Map<UUID, List<GuestKycResponse>> kycsByBooking) {
		PropertyEntity prop = propMap.get(b.getPropertyId());
		UnitEntity unit = unitMap.get(b.getUnitId());
		UserEntity guest = guestMap.get(b.getGuestId());
		MealPlanEntity meal = b.getMealPlanId() != null ? mealMap.get(b.getMealPlanId()) : null;
		List<GuestKycResponse> kycs = kycsByBooking.getOrDefault(b.getId(), List.of());
		int verifiedCount = (int) kycs.stream().filter(GuestKycResponse::verified).count();

		return new OpsTodayResponse.OpsBookingSummary(
				b.getBookingCode(),
				b.getPropertyId(),
				prop != null ? prop.getName() : "Property",
				b.getUnitId(),
				unit != null ? unit.getName() : "Unit",
				guest != null ? guest.getFullName() : "Guest",
				guest != null ? guest.getPhone() : "",
				b.getCheckIn(),
				b.getCheckOut(),
				b.getAdults(),
				b.getChildren(),
				b.getPets(),
				meal != null ? meal.getName() : null,
				b.getStatus(),
				kycs.size(),
				verifiedCount,
				kycs);
	}

	private OpsBookingDetailResponse toDetail(BookingEntity b) {
		PropertyEntity prop = propertyRepository.findById(b.getPropertyId()).orElse(null);
		UnitEntity unit = unitRepository.findById(b.getUnitId()).orElse(null);
		UserEntity guest = userRepository.findById(b.getGuestId()).orElse(null);
		MealPlanEntity meal = b.getMealPlanId() != null
				? mealPlanRepository.findById(b.getMealPlanId()).orElse(null)
				: null;
		List<GuestKycResponse> kycs = kycRepository.findByBookingId(b.getId()).stream()
				.map(GuestKycResponse::from)
				.toList();
		List<OpsInspectionPhotoResponse> inspectionPhotos = inspectionPhotoRepository != null
				? inspectionPhotoRepository.findByBookingIdOrderByCreatedAtAsc(b.getId()).stream()
						.map(p -> new OpsInspectionPhotoResponse(
								p.getId(), b.getBookingCode(), p.getObjectKey(), p.getCreatedAt()))
						.toList()
				: List.of();
		return new OpsBookingDetailResponse(
				b.getBookingCode(),
				b.getPropertyId(),
				prop != null ? prop.getName() : "Property",
				b.getUnitId(),
				unit != null ? unit.getName() : "Unit",
				guest != null ? guest.getFullName() : "Guest",
				guest != null ? guest.getPhone() : "",
				b.getCheckIn(),
				b.getCheckOut(),
				b.getAdults(),
				b.getChildren(),
				b.getPets(),
				meal != null ? meal.getName() : null,
				b.getStatus(),
				kycs,
				inspectionPhotos);
	}
}
