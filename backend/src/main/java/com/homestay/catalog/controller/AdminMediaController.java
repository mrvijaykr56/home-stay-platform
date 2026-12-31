package com.homestay.catalog.controller;

import com.homestay.catalog.dto.PropertyMediaResponse;
import com.homestay.catalog.dto.PropertyMediaUpdateRequest;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.common.security.AuthenticatedUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import com.homestay.catalog.service.AdminMediaService;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminMediaController {

	private final AdminMediaService mediaService;

	public AdminMediaController(AdminMediaService mediaService) {
		this.mediaService = mediaService;
	}

	@GetMapping("/properties/{propertyId}/media")
	public ResponseEntity<List<PropertyMediaResponse>> listByProperty(@PathVariable UUID propertyId) {
		return ResponseEntity.ok(mediaService.listByProperty(propertyId));
	}

	public ResponseEntity<PropertyMediaResponse> upload(
			UUID propertyId,
			MultipartFile file,
			String caption,
			int displayOrder,
			boolean hero,
			AuthenticatedUser actor) {
		return upload(propertyId, file, caption, displayOrder, hero, PropertyMediaType.IMAGE, actor);
	}

	@PostMapping(value = "/properties/{propertyId}/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<PropertyMediaResponse> upload(
			@PathVariable UUID propertyId,
			@RequestPart("file") MultipartFile file,
			@RequestParam(required = false) @Size(max = 200, message = "Caption must be at most 200 characters") String caption,
			@RequestParam(defaultValue = "0") int displayOrder,
			@RequestParam(defaultValue = "false") boolean hero,
			@RequestParam(defaultValue = "IMAGE") PropertyMediaType mediaType,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(mediaService.upload(propertyId, file, mediaType, caption, displayOrder, hero, actor.userId()));
	}

	@PutMapping("/media/{mediaId}")
	public ResponseEntity<PropertyMediaResponse> updateMetadata(
			@PathVariable UUID mediaId,
			@Valid @RequestBody PropertyMediaUpdateRequest request,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		return ResponseEntity.ok(mediaService.updateMetadata(mediaId, request, actor.userId()));
	}

	@DeleteMapping("/media/{mediaId}")
	public ResponseEntity<Void> delete(
			@PathVariable UUID mediaId,
			@AuthenticationPrincipal AuthenticatedUser actor) {
		mediaService.delete(mediaId, actor.userId());
		return ResponseEntity.noContent().build();
	}
}
