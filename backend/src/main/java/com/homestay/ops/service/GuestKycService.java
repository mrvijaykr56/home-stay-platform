package com.homestay.ops.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.ops.dto.GuestKycResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.ops.entity.GuestKycEntity;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.GuestKycRepository;

@Service
public class GuestKycService {

	private static final long MAX_KYC_BYTES = 10L * 1024L * 1024L;

	private final BookingRepository bookingRepository;
	private final GuestKycRepository guestKycRepository;
	private final ObjectStorageAdapter storageAdapter;

	public GuestKycService(
			BookingRepository bookingRepository,
			GuestKycRepository guestKycRepository,
			ObjectStorageAdapter storageAdapter) {
		this.bookingRepository = bookingRepository;
		this.guestKycRepository = guestKycRepository;
		this.storageAdapter = storageAdapter;
	}

	@Transactional(readOnly = true)
	public List<GuestKycResponse> listKyc(String bookingCode, AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCode(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		if (actor.role() != UserRole.ADMIN && !booking.getGuestId().equals(actor.userId())) {
			throw new ForbiddenException("BOOKING_ACCESS_DENIED", "You cannot view KYC for another guest's booking");
		}
		return guestKycRepository.findByBookingIdOrderByCreatedAtDesc(booking.getId())
				.stream()
				.map(GuestKycResponse::from)
				.toList();
	}

	@Transactional
	public GuestKycResponse uploadKyc(
			String bookingCode,
			String guestName,
			GuestIdType idType,
			boolean foreignNational,
			MultipartFile file,
			AuthenticatedUser actor) {
		BookingEntity booking = bookingRepository.findByBookingCode(bookingCode.trim().toUpperCase(Locale.ROOT))
				.orElseThrow(() -> new ResourceNotFoundException("BOOKING_NOT_FOUND", "Booking not found"));
		if (actor.role() != UserRole.ADMIN && !booking.getGuestId().equals(actor.userId())) {
			throw new ForbiddenException("BOOKING_ACCESS_DENIED", "You cannot upload KYC for another guest's booking");
		}
		return saveVerifiedKyc(booking, guestName, idType, foreignNational, file);
	}

	@Transactional
	public GuestKycResponse uploadKycForAssignedStaff(
			BookingEntity booking,
			String guestName,
			GuestIdType idType,
			boolean foreignNational,
			MultipartFile file) {
		return saveVerifiedKyc(booking, guestName, idType, foreignNational, file);
	}

	private GuestKycResponse saveVerifiedKyc(
			BookingEntity booking,
			String guestName,
			GuestIdType idType,
			boolean foreignNational,
			MultipartFile file) {
		if (guestName == null || guestName.isBlank()) {
			throw new BadRequestException("GUEST_NAME_REQUIRED", "guestName is required");
		}
		String cleanName = guestName.trim();
		if (cleanName.length() > 120) {
			throw new BadRequestException("GUEST_NAME_TOO_LONG", "guestName must be at most 120 characters");
		}
		if (idType == null) {
			throw new BadRequestException("ID_TYPE_REQUIRED", "idType is required");
		}
		if (foreignNational && idType != GuestIdType.PASSPORT) {
			throw new BadRequestException("PASSPORT_REQUIRED_FOR_FOREIGN_NATIONAL",
					"Foreign nationals must provide a valid PASSPORT for FRRO Form C compliance");
		}
		if (file == null || file.isEmpty()) {
			throw new BadRequestException("EMPTY_KYC_FILE", "KYC document file must not be empty");
		}
		if (file.getSize() > MAX_KYC_BYTES) {
			throw new BadRequestException("KYC_FILE_TOO_LARGE", "KYC file exceeds 10MB limit");
		}
		if (booking.getStatus() == com.homestay.booking.enums.BookingStatus.CANCELLED
				|| booking.getStatus() == com.homestay.booking.enums.BookingStatus.EXPIRED
				|| booking.getStatus() == com.homestay.booking.enums.BookingStatus.COMPLETED) {
			throw new BadRequestException("BOOKING_CLOSED", "Cannot upload KYC for closed bookings");
		}

		byte[] bytes = readBytes(file);
		if (bytes.length > MAX_KYC_BYTES) {
			throw new BadRequestException("KYC_FILE_TOO_LARGE", "KYC file exceeds 10MB limit");
		}
		DetectedKycFormat format = detectFormat(bytes);
		String privateKey = "kyc/" + booking.getId() + "/" + UUID.randomUUID() + "." + format.ext();
		storageAdapter.uploadPrivateKyc(privateKey, bytes, format.contentType());

		GuestKycEntity kyc = new GuestKycEntity();
		kyc.setBookingId(booking.getId());
		kyc.setGuestName(cleanName);
		kyc.setIdType(idType);
		kyc.setForeignNational(foreignNational);
		kyc.setDocumentR2Key(privateKey);

		try {
			return GuestKycResponse.from(guestKycRepository.saveAndFlush(kyc));
		}
		catch (RuntimeException ex) {
			storageAdapter.deletePrivateObject(privateKey);
			throw ex;
		}
	}

	private static byte[] readBytes(MultipartFile file) {
		try {
			return file.getBytes();
		}
		catch (IOException ex) {
			throw new BadRequestException("UNREADABLE_KYC_FILE", "Could not read KYC document bytes");
		}
	}

	public static DetectedKycFormat detectFormat(byte[] bytes) {
		if (bytes.length >= 4 && "%PDF".equals(new String(bytes, 0, 4, StandardCharsets.US_ASCII))) {
			return new DetectedKycFormat("pdf", "application/pdf");
		}
		if (bytes.length >= 3
				&& (bytes[0] & 0xFF) == 0xFF
				&& (bytes[1] & 0xFF) == 0xD8
				&& (bytes[2] & 0xFF) == 0xFF) {
			return new DetectedKycFormat("jpg", "image/jpeg");
		}
		if (bytes.length >= 8
				&& (bytes[0] & 0xFF) == 0x89
				&& bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G'
				&& bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
			return new DetectedKycFormat("png", "image/png");
		}
		if (bytes.length >= 12
				&& "RIFF".equals(new String(bytes, 0, 4, StandardCharsets.US_ASCII))
				&& "WEBP".equals(new String(bytes, 8, 4, StandardCharsets.US_ASCII))) {
			return new DetectedKycFormat("webp", "image/webp");
		}
		throw new BadRequestException("UNSUPPORTED_KYC_FORMAT",
				"Only JPEG, PNG, WebP, or PDF KYC documents are permitted");
	}

	public record DetectedKycFormat(String ext, String contentType) {
	}
}
