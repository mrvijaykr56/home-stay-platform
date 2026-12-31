package com.homestay.catalog.service;

import com.homestay.catalog.dto.PropertyMediaResponse;
import com.homestay.catalog.dto.PropertyMediaUpdateRequest;
import com.homestay.common.audit.AdminAuditLogger;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.common.storage.StorageResult;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;

@Service
public class AdminMediaService {

	private static final Logger log = LoggerFactory.getLogger(AdminMediaService.class);
	private static final long MAX_IMAGE_BYTES = 10L * 1024L * 1024L;
	private static final long MAX_PANORAMA_BYTES = 15L * 1024L * 1024L;
	private static final long MAX_VIDEO_BYTES = 50L * 1024L * 1024L;

	private final PropertyMediaRepository mediaRepository;
	private final PropertyRepository propertyRepository;
	private final ObjectStorageAdapter storageAdapter;
	private final AdminAuditLogger auditLogger;

	public AdminMediaService(
			PropertyMediaRepository mediaRepository,
			PropertyRepository propertyRepository,
			ObjectStorageAdapter storageAdapter,
			AdminAuditLogger auditLogger) {
		this.mediaRepository = mediaRepository;
		this.propertyRepository = propertyRepository;
		this.storageAdapter = storageAdapter;
		this.auditLogger = auditLogger;
	}

	@Transactional(readOnly = true)
	public List<PropertyMediaResponse> listByProperty(UUID propertyId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
		return mediaRepository.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(propertyId)
				.stream().map(PropertyMediaResponse::from).toList();
	}

	@Transactional
	public PropertyMediaResponse upload(
			UUID propertyId,
			MultipartFile file,
			String caption,
			int displayOrder,
			boolean hero,
			UUID actorUserId) {
		return upload(propertyId, file, PropertyMediaType.IMAGE, caption, displayOrder, hero, actorUserId);
	}

	@Transactional
	public PropertyMediaResponse upload(
			UUID propertyId,
			MultipartFile file,
			PropertyMediaType mediaType,
			String caption,
			int displayOrder,
			boolean hero,
			UUID actorUserId) {
		if (!propertyRepository.existsById(propertyId)) {
			throw new ResourceNotFoundException("PROPERTY_NOT_FOUND", "Property not found");
		}
		if (displayOrder < 0) {
			throw new BadRequestException("INVALID_DISPLAY_ORDER", "displayOrder must be >= 0");
		}
		PropertyMediaType resolvedType = mediaType != null ? mediaType : PropertyMediaType.IMAGE;
		if (resolvedType == PropertyMediaType.VIDEO && hero) {
			throw new BadRequestException("HERO_MUST_BE_IMAGE", "Hero cover must be an image rather than video");
		}
		if (file == null || file.isEmpty()) {
			throw new BadRequestException("EMPTY_MEDIA_FILE", "Uploaded media file must not be empty");
		}
		long maxAllowedBytes = switch (resolvedType) {
			case VIDEO -> MAX_VIDEO_BYTES;
			case PANORAMA_360 -> MAX_PANORAMA_BYTES;
			case IMAGE -> MAX_IMAGE_BYTES;
		};
		if (file.getSize() > maxAllowedBytes) {
			throw new BadRequestException("MEDIA_TOO_LARGE",
					"Uploaded media exceeds " + (maxAllowedBytes / (1024 * 1024)) + "MB limit");
		}

		if (caption != null && caption.trim().length() > 200) {
			throw new BadRequestException("CAPTION_TOO_LONG", "Caption must be at most 200 characters");
		}
		byte[] bytes = readBytes(file);
		if (bytes.length > maxAllowedBytes) {
			throw new BadRequestException("MEDIA_TOO_LARGE",
					"Uploaded media exceeds " + (maxAllowedBytes / (1024 * 1024)) + "MB limit");
		}
		DetectedImageFormat format = resolvedType == PropertyMediaType.VIDEO
				? detectVideoFormat(bytes)
				: detectFormat(bytes);
		String objectKey = "properties/" + propertyId + "/" + UUID.randomUUID() + "." + format.extension();

		if (hero) {
			clearHeroFlag(propertyId);
		}
		StorageResult uploaded = storageAdapter.uploadPublicMedia(objectKey, bytes, format.contentType());

		PropertyMediaEntity entity = new PropertyMediaEntity();
		entity.setPropertyId(propertyId);
		entity.setR2Key(uploaded.key());
		entity.setCdnUrl(uploaded.cdnUrl());
		entity.setMediaType(resolvedType);
		entity.setCaption(caption != null && !caption.isBlank() ? caption.trim() : null);
		entity.setDisplayOrder(displayOrder);
		entity.setHero(hero);

		try {
			PropertyMediaEntity saved = mediaRepository.saveAndFlush(entity);
			auditLogger.logMutation(actorUserId, "UPLOAD", "PROPERTY_MEDIA", saved.getId());
			return PropertyMediaResponse.from(saved);
		}
		catch (RuntimeException ex) {
			try {
				storageAdapter.deletePublicMedia(uploaded.key());
			}
			catch (RuntimeException deleteEx) {
				log.warn("Failed to compensate delete public media key={}", uploaded.key(), deleteEx);
			}
			throw ex;
		}
	}

	@Transactional
	public PropertyMediaResponse updateMetadata(UUID mediaId, PropertyMediaUpdateRequest req, UUID actorUserId) {
		PropertyMediaEntity entity = mediaRepository.findById(mediaId)
				.orElseThrow(() -> new ResourceNotFoundException("MEDIA_NOT_FOUND", "Property media not found"));
		PropertyMediaType targetType = req.mediaType() != null ? req.mediaType() : entity.getMediaType();
		if (targetType == PropertyMediaType.VIDEO && req.hero()) {
			throw new BadRequestException("HERO_MUST_BE_IMAGE", "Hero cover must be an image rather than video");
		}
		if (req.hero() && !entity.isHero()) {
			clearHeroFlag(entity.getPropertyId());
		}
		entity.setMediaType(targetType);
		entity.setCaption(req.caption() != null && !req.caption().isBlank() ? req.caption().trim() : null);
		entity.setDisplayOrder(req.displayOrder());
		entity.setHero(req.hero());
		PropertyMediaEntity saved = mediaRepository.save(entity);
		auditLogger.logMutation(actorUserId, "UPDATE", "PROPERTY_MEDIA", saved.getId());
		return PropertyMediaResponse.from(saved);
	}

	@Transactional
	public void delete(UUID mediaId, UUID actorUserId) {
		PropertyMediaEntity entity = mediaRepository.findById(mediaId)
				.orElseThrow(() -> new ResourceNotFoundException("MEDIA_NOT_FOUND", "Property media not found"));
		String r2Key = entity.getR2Key();
		mediaRepository.delete(entity);
		mediaRepository.flush();
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					storageAdapter.deletePublicMedia(r2Key);
				}
			});
		}
		else {
			storageAdapter.deletePublicMedia(r2Key);
		}
		auditLogger.logMutation(actorUserId, "DELETE", "PROPERTY_MEDIA", mediaId);
	}

	private void clearHeroFlag(UUID propertyId) {
		List<PropertyMediaEntity> existing = mediaRepository
				.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(propertyId);
		boolean modified = false;
		for (PropertyMediaEntity media : existing) {
			if (media.isHero()) {
				media.setHero(false);
				mediaRepository.save(media);
				modified = true;
			}
		}
		if (modified) {
			// Flush UPDATEs before inserting/updating a new hero row so uq_property_media_hero never collides
			mediaRepository.flush();
		}
	}

	private static byte[] readBytes(MultipartFile file) {
		try {
			return file.getBytes();
		}
		catch (IOException ex) {
			throw new BadRequestException("UNREADABLE_MEDIA_FILE", "Could not read uploaded image bytes");
		}
	}

	public static DetectedImageFormat detectFormat(byte[] bytes) {
		if (bytes.length >= 3
				&& (bytes[0] & 0xFF) == 0xFF
				&& (bytes[1] & 0xFF) == 0xD8
				&& (bytes[2] & 0xFF) == 0xFF) {
			return new DetectedImageFormat("jpg", "image/jpeg");
		}
		if (bytes.length >= 8
				&& (bytes[0] & 0xFF) == 0x89
				&& bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G'
				&& bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
			return new DetectedImageFormat("png", "image/png");
		}
		if (bytes.length >= 12
				&& "RIFF".equals(new String(bytes, 0, 4, StandardCharsets.US_ASCII))
				&& "WEBP".equals(new String(bytes, 8, 4, StandardCharsets.US_ASCII))) {
			return new DetectedImageFormat("webp", "image/webp");
		}
		if (bytes.length >= 12
				&& "ftyp".equals(new String(bytes, 4, 4, StandardCharsets.US_ASCII))) {
			String brand = new String(bytes, 8, 4, StandardCharsets.US_ASCII);
			if ("avif".equals(brand) || "avis".equals(brand) || "mif1".equals(brand) || "msf1".equals(brand)) {
				return new DetectedImageFormat("avif", "image/avif");
			}
		}
		throw new BadRequestException("UNSUPPORTED_MEDIA_FORMAT",
				"Only valid JPEG, PNG, WebP, or AVIF images are permitted");
	}

	public static DetectedImageFormat detectVideoFormat(byte[] bytes) {
		if (bytes.length >= 12
				&& "ftyp".equals(new String(bytes, 4, 4, StandardCharsets.US_ASCII))) {
			String brand = new String(bytes, 8, 4, StandardCharsets.US_ASCII);
			if (!"avif".equals(brand) && !"avis".equals(brand) && !"mif1".equals(brand) && !"msf1".equals(brand)) {
				return new DetectedImageFormat("mp4", "video/mp4");
			}
		}
		if (bytes.length >= 4
				&& (bytes[0] & 0xFF) == 0x1A
				&& (bytes[1] & 0xFF) == 0x45
				&& (bytes[2] & 0xFF) == 0xDF
				&& (bytes[3] & 0xFF) == 0xA3) {
			return new DetectedImageFormat("webm", "video/webm");
		}
		throw new BadRequestException("UNSUPPORTED_MEDIA_FORMAT",
				"Only valid MP4 or WebM videos are permitted");
	}

	public record DetectedImageFormat(String extension, String contentType) {
	}
}
