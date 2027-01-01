package com.homestay.catalog.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.dto.CreateReviewRequest;
import com.homestay.catalog.dto.PropertyReviewResponse;
import com.homestay.catalog.dto.PropertyReviewSummaryResponse;
import com.homestay.catalog.dto.PropertyReviewsPageResponse;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyReviewEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.PropertyReviewRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manages verified-stay guest reviews (gated strictly to COMPLETED bookings) and category ratings.
 */
@Service
public class PropertyReviewService {

	private static final DateTimeFormatter STAY_MONTH_FMT = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);

	private final PropertyRepository propertyRepository;
	private final PropertyReviewRepository reviewRepository;
	private final BookingRepository bookingRepository;
	private final UserRepository userRepository;

	public PropertyReviewService(
			PropertyRepository propertyRepository,
			PropertyReviewRepository reviewRepository,
			BookingRepository bookingRepository,
			UserRepository userRepository) {
		this.propertyRepository = propertyRepository;
		this.reviewRepository = reviewRepository;
		this.bookingRepository = bookingRepository;
		this.userRepository = userRepository;
	}

	@Transactional(readOnly = true)
	public PropertyReviewsPageResponse getReviewsForProperty(String slug) {
		PropertyEntity property = propertyRepository
				.findBySlugAndPublishedTrue(slug.trim().toLowerCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Published property not found"));

		List<PropertyReviewEntity> entities = reviewRepository.findByPropertyIdOrderByCreatedAtDesc(property.getId());
		List<PropertyReviewResponse> responses = entities.stream().map(PropertyReviewResponse::from).toList();
		PropertyReviewSummaryResponse summary = computeSummary(entities);
		return new PropertyReviewsPageResponse(summary, responses);
	}

	@Transactional
	public PropertyReviewResponse submitReview(String bookingCode, CreateReviewRequest req, AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCode(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		if (actor.role() != UserRole.ADMIN && !booking.getGuestId().equals(actor.userId())) {
			throw new ForbiddenException("BOOKING_ACCESS_DENIED", "You can only review your own completed stay");
		}
		if (booking.getStatus() != BookingStatus.COMPLETED) {
			throw new BadRequestException("STAY_NOT_COMPLETED",
					"Reviews can only be submitted after checkout completion");
		}
		if (reviewRepository.existsByBookingId(booking.getId())) {
			throw new ConflictException("REVIEW_ALREADY_SUBMITTED",
					"A verified review has already been submitted for booking " + booking.getBookingCode());
		}

		String guestName = userRepository.findById(booking.getGuestId())
				.map(UserEntity::getFullName)
				.filter(name -> name != null && !name.isBlank())
				.orElse("Verified Guest");

		PropertyReviewEntity review = new PropertyReviewEntity();
		review.setPropertyId(booking.getPropertyId());
		review.setBookingId(booking.getId());
		review.setGuestId(booking.getGuestId());
		review.setGuestDisplayName(formatGuestDisplayName(guestName));
		review.setOverallRating(req.overallRating());
		review.setCaretakerScore(req.caretakerScore());
		review.setCleanlinessScore(req.cleanlinessScore());
		review.setConnectivityScore(req.connectivityScore());
		review.setWarmthScore(req.warmthScore());
		review.setComment(req.comment().trim());
		review.setStayMonth(booking.getCheckIn().format(STAY_MONTH_FMT));
		review.setVerifiedStay(true);

		PropertyReviewEntity saved = reviewRepository.save(review);
		return PropertyReviewResponse.from(saved);
	}

	static PropertyReviewSummaryResponse computeSummary(List<PropertyReviewEntity> reviews) {
		if (reviews.isEmpty()) {
			return new PropertyReviewSummaryResponse(null, 0, null, null, null, null);
		}
		double overall = 0;
		double caretaker = 0;
		double cleanliness = 0;
		double connectivity = 0;
		double warmth = 0;
		for (PropertyReviewEntity r : reviews) {
			overall += r.getOverallRating();
			caretaker += r.getCaretakerScore();
			cleanliness += r.getCleanlinessScore();
			connectivity += r.getConnectivityScore();
			warmth += r.getWarmthScore();
		}
		int n = reviews.size();
		return new PropertyReviewSummaryResponse(
				roundOneDecimal(overall / n),
				n,
				roundOneDecimal(caretaker / n),
				roundOneDecimal(cleanliness / n),
				roundOneDecimal(connectivity / n),
				roundOneDecimal(warmth / n));
	}

	private static double roundOneDecimal(double val) {
		return Math.round(val * 10.0) / 10.0;
	}

	static String formatGuestDisplayName(String fullName) {
		String trimmed = fullName != null ? fullName.trim() : "";
		if (trimmed.isEmpty()) {
			return "Verified Guest";
		}
		String[] parts = trimmed.split("\\s+");
		if (parts.length == 1) {
			return parts[0];
		}
		return parts[0] + " " + parts[parts.length - 1].charAt(0) + ".";
	}
}
