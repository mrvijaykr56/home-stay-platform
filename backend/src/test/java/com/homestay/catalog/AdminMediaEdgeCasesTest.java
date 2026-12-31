package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.storage.ObjectStorageAdapter;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import com.homestay.catalog.dto.PropertyMediaUpdateRequest;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.common.storage.StorageResult;
import static org.mockito.ArgumentMatchers.any;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.service.AdminMediaService;

class AdminMediaEdgeCasesTest {

	@Test
	void detectsAllSupportedImageFormatsAndRejectsInvalidUploads() {
		assertThat(AdminMediaService.detectFormat(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0})
				.extension()).isEqualTo("jpg");
		assertThat(AdminMediaService.detectFormat(new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A})
				.extension()).isEqualTo("png");
		assertThat(AdminMediaService.detectFormat("RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII))
				.extension()).isEqualTo("webp");
		assertThat(AdminMediaService.detectFormat("0000ftypavif".getBytes(StandardCharsets.US_ASCII))
				.extension()).isEqualTo("avif");
		assertThatThrownBy(() -> AdminMediaService.detectFormat("BAD".getBytes(StandardCharsets.US_ASCII)))
				.isInstanceOf(BadRequestException.class);
		assertThat(AdminMediaService.detectVideoFormat("0000ftypisom".getBytes(StandardCharsets.US_ASCII))
				.contentType()).isEqualTo("video/mp4");
		assertThat(AdminMediaService.detectVideoFormat(new byte[]{0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0})
				.contentType()).isEqualTo("video/webm");
		assertThatThrownBy(() -> AdminMediaService.detectVideoFormat("0000ftypavif".getBytes(StandardCharsets.US_ASCII)))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> AdminMediaService.detectVideoFormat("BAD".getBytes(StandardCharsets.US_ASCII)))
				.isInstanceOf(BadRequestException.class);

		PropertyMediaRepository mediaRepo = mock(PropertyMediaRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		ObjectStorageAdapter storage = mock(ObjectStorageAdapter.class);
		AdminAuditLogger audit = mock(AdminAuditLogger.class);
		AdminMediaService svc = new AdminMediaService(mediaRepo, propRepo, storage, audit);

		UUID propId = UUID.randomUUID();
		when(propRepo.existsById(propId)).thenReturn(true);
		UUID actor = UUID.randomUUID();

		MockMultipartFile empty = new MockMultipartFile("file", "e.png", "image/png", new byte[0]);
		assertThatThrownBy(() -> svc.upload(propId, empty, "c", 0, false, actor))
				.isInstanceOf(BadRequestException.class);

		MockMultipartFile valid = new MockMultipartFile("file", "a.png", "image/png", new byte[]{1, 2, 3});
		assertThatThrownBy(() -> svc.upload(propId, valid, "c", -1, false, actor))
				.isInstanceOf(BadRequestException.class);

		MockMultipartFile mp4 = new MockMultipartFile(
				"file", "tour.mp4", "video/mp4", "0000ftypisom1234".getBytes(StandardCharsets.US_ASCII));
		assertThatThrownBy(() -> svc.upload(propId, mp4, PropertyMediaType.VIDEO, "Hero video?", 1, true, actor))
				.isInstanceOf(BadRequestException.class);
		assertThatThrownBy(() -> svc.upload(propId, valid, PropertyMediaType.IMAGE, "x".repeat(201), 1, false, actor))
				.isInstanceOf(BadRequestException.class);

		when(storage.uploadPublicMedia(any(), any(), any()))
				.thenReturn(new StorageResult("properties/p/v.mp4", "http://localhost:8080/media/properties/p/v.mp4"));
		when(mediaRepo.saveAndFlush(any(PropertyMediaEntity.class))).thenAnswer(inv -> {
			PropertyMediaEntity e = inv.getArgument(0);
			e.setId(UUID.randomUUID());
			return e;
		});
		var uploadedVideo = svc.upload(propId, mp4, PropertyMediaType.VIDEO, "Walkthrough", 5, false, actor);
		assertThat(uploadedVideo.mediaType()).isEqualTo(PropertyMediaType.VIDEO);
		assertThat(uploadedVideo.cdnUrl()).endsWith(".mp4");

		byte[] jpeg = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0};
		MockMultipartFile pano = new MockMultipartFile("file", "pano.jpg", "image/jpeg", jpeg);
		when(storage.uploadPublicMedia(any(), any(), any()))
				.thenReturn(new StorageResult("properties/p/pano.jpg", "http://localhost:8080/media/properties/p/pano.jpg"));
		var uploadedPano = svc.upload(propId, pano, PropertyMediaType.PANORAMA_360, "360 View", 6, false, actor);
		assertThat(uploadedPano.mediaType()).isEqualTo(PropertyMediaType.PANORAMA_360);

		UUID videoId = UUID.randomUUID();
		PropertyMediaEntity existingVideo = new PropertyMediaEntity();
		existingVideo.setId(videoId);
		existingVideo.setPropertyId(propId);
		existingVideo.setMediaType(PropertyMediaType.VIDEO);
		when(mediaRepo.findById(videoId)).thenReturn(Optional.of(existingVideo));
		assertThatThrownBy(() -> svc.updateMetadata(
				videoId, new PropertyMediaUpdateRequest("Vid", 1, true, PropertyMediaType.VIDEO), actor))
				.isInstanceOf(BadRequestException.class);

		UUID missingMedia = UUID.randomUUID();
		when(mediaRepo.findById(missingMedia)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.delete(missingMedia, actor))
				.isInstanceOf(ResourceNotFoundException.class);
	}
}
