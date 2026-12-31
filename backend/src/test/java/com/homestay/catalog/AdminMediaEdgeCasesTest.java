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

		UUID missingMedia = UUID.randomUUID();
		when(mediaRepo.findById(missingMedia)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.delete(missingMedia, actor))
				.isInstanceOf(ResourceNotFoundException.class);
	}
}
