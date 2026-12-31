package com.homestay.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.catalog.service.AdminMediaService;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.common.storage.LocalStubStorageAdapter;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.notification.repository.OutboxEventRepository;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.ops.enums.GuestIdType;
import com.homestay.ops.repository.GuestKycRepository;
import com.homestay.ops.repository.PropertyCaretakerRepository;
import com.homestay.ops.service.GuestKycService;
import com.homestay.ops.service.OpsService;

class FinalCoverageGateTest {

	@TempDir
	Path tempDir;

	@Test
	void coversKycFormatDetectionMediaErrorsAndLocalStorageGuards() throws Exception {
		assertThat(GuestKycService.detectFormat(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0}).ext())
				.isEqualTo("jpg");
		assertThat(GuestKycService.detectFormat(new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}).ext())
				.isEqualTo("png");
		assertThat(GuestKycService.detectFormat("RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII)).ext())
				.isEqualTo("webp");
		assertThat(GuestKycService.detectFormat("%PDF-1.7".getBytes(StandardCharsets.US_ASCII)).ext())
				.isEqualTo("pdf");
		assertThatThrownBy(() -> GuestKycService.detectFormat("NO".getBytes(StandardCharsets.US_ASCII)))
				.isInstanceOf(BadRequestException.class);

		// GuestKycService >10MB and unreadable IOException
		BookingRepository bookingRepo = mock(BookingRepository.class);
		GuestKycRepository kycRepo = mock(GuestKycRepository.class);
		ObjectStorageAdapter storage = mock(ObjectStorageAdapter.class);
		GuestKycService kycSvc = new GuestKycService(bookingRepo, kycRepo, storage);

		BookingEntity booking = new BookingEntity();
		ReflectionTestUtils.setField(booking, "id", UUID.randomUUID());
		booking.setStatus(BookingStatus.CONFIRMED);

		MultipartFile tooBig = mock(MultipartFile.class);
		when(tooBig.isEmpty()).thenReturn(false);
		when(tooBig.getSize()).thenReturn(11L * 1024L * 1024L);
		assertThatThrownBy(() -> kycSvc.uploadKycForAssignedStaff(booking, "G", GuestIdType.AADHAAR, false, tooBig))
				.isInstanceOf(BadRequestException.class);

		MultipartFile unreadable = mock(MultipartFile.class);
		when(unreadable.isEmpty()).thenReturn(false);
		when(unreadable.getSize()).thenReturn(10L);
		when(unreadable.getBytes()).thenThrow(new IOException("boom"));
		assertThatThrownBy(() -> kycSvc.uploadKycForAssignedStaff(booking, "G", GuestIdType.AADHAAR, false, unreadable))
				.isInstanceOf(BadRequestException.class);

		// AdminMediaService >10MB, unreadable, hero flag clear, update missing
		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		AdminMediaService mediaSvc = new AdminMediaService(mediaRepo, propRepo, storage, mock(AdminAuditLogger.class));
		UUID propId = UUID.randomUUID();
		UUID actor = UUID.randomUUID();
		when(propRepo.existsById(propId)).thenReturn(true);
		assertThatThrownBy(() -> mediaSvc.upload(propId, tooBig, "c", 0, false, actor))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> mediaSvc.upload(propId, unreadable, "c", 0, false, actor))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> mediaSvc.listByProperty(UUID.randomUUID()))
				.isInstanceOf(ResourceNotFoundException.class);

		// LocalStubStorageAdapter invalid keys
		StorageProperties sp = new StorageProperties();
		sp.setLocalRootDir(tempDir.toString());
		sp.setPublicMediaCdnBaseUrl("http://localhost:8080/media");
		LocalStubStorageAdapter local = new LocalStubStorageAdapter(sp);
		assertThatThrownBy(() -> local.uploadPublicMedia("", new byte[]{1}, "image/png"))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> local.uploadPublicMedia("   ", new byte[]{1}, "image/png"))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> local.uploadPublicMedia(null, new byte[]{1}, "image/png"))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> local.deletePublicMedia("../bad"))
				.isInstanceOf(BadRequestException.class);

		// OpsService verifyKyc & getKycSignedUrl missing record + inspection photo tooBig/unreadable
		OpsService opsSvc = new OpsService(
				mock(PropertyCaretakerRepository.class), propRepo, mock(UnitRepository.class),
				mock(MealPlanRepository.class), bookingRepo, kycRepo, kycSvc,
				mock(UserRepository.class), storage, mock(OutboxEventRepository.class),
				mock(AdminAuditLogger.class));
		AuthenticatedUser admin = new AuthenticatedUser(actor, UserRole.ADMIN, "+919999999999", "a@t.in");
		UUID missingKyc = UUID.randomUUID();
		when(kycRepo.findById(missingKyc)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> opsSvc.verifyKyc(missingKyc, admin)).isInstanceOf(ResourceNotFoundException.class);
		assertThatThrownBy(() -> opsSvc.getKycSignedUrl(missingKyc, admin)).isInstanceOf(ResourceNotFoundException.class);

		booking.setBookingCode("HS-F");
		when(bookingRepo.findByBookingCode("HS-F")).thenReturn(Optional.of(booking));
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-F", tooBig, admin))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> opsSvc.uploadInspectionPhoto("HS-F", unreadable, admin))
				.isInstanceOf(BadRequestException.class);

		// Also cover hero-clearing loop in AdminMediaService
		PropertyMediaEntity existingHero = new PropertyMediaEntity();
		existingHero.setPropertyId(propId);
		existingHero.setHero(true);
		when(mediaRepo.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(propId))
				.thenReturn(List.of(existingHero));
		MockMultipartFile validPng = new MockMultipartFile("file", "h.png", "image/png",
				new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});
		when(storage.uploadPublicMedia(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
				org.mockito.ArgumentMatchers.any()))
				.thenReturn(new com.homestay.common.storage.StorageResult("k", "http://cdn/k"));
		when(mediaRepo.save(org.mockito.ArgumentMatchers.any(PropertyMediaEntity.class)))
				.thenAnswer(inv -> inv.getArgument(0));
		when(mediaRepo.saveAndFlush(org.mockito.ArgumentMatchers.any(PropertyMediaEntity.class)))
				.thenAnswer(inv -> inv.getArgument(0));
		assertThat(mediaSvc.upload(propId, validPng, "hero", 0, true, actor).hero()).isTrue();
		assertThat(existingHero.isHero()).isFalse();
	}
}
