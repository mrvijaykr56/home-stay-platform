package com.homestay.booking.service;

import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.exception.BadRequestException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Resolves physical leaf ROOM unit IDs sorted deterministically by unit_id ASC to prevent deadlocks.
 */
@Component
public class LeafUnitResolver {

	private final UnitRepository unitRepository;

	public LeafUnitResolver(UnitRepository unitRepository) {
		this.unitRepository = unitRepository;
	}

	public ResolvedLeafUnits resolve(UnitEntity targetUnit) {
		if (targetUnit.getUnitType() == UnitType.ROOM) {
			List<UUID> leafIds = List.of(targetUnit.getId());
			List<UUID> relatedIds = new ArrayList<>();
			relatedIds.add(targetUnit.getId());
			if (targetUnit.getParentUnitId() != null) {
				relatedIds.add(targetUnit.getParentUnitId());
			}
			relatedIds.sort(Comparator.comparing(UUID::toString));
			return new ResolvedLeafUnits(leafIds, relatedIds);
		}

		List<UnitEntity> childRooms = unitRepository.findByParentUnitIdAndActiveTrueOrderByIdAsc(targetUnit.getId());
		if (childRooms.isEmpty()) {
			throw new BadRequestException("NO_CHILD_ROOMS",
					"ENTIRE_VILLA unit must have at least one active child ROOM unit");
		}
		List<UUID> leafIds = childRooms.stream()
				.map(UnitEntity::getId)
				.sorted(Comparator.comparing(UUID::toString))
				.toList();
		List<UUID> relatedIds = new ArrayList<>(leafIds);
		relatedIds.add(targetUnit.getId());
		relatedIds.sort(Comparator.comparing(UUID::toString));
		return new ResolvedLeafUnits(leafIds, relatedIds);
	}

	public record ResolvedLeafUnits(List<UUID> leafRoomIdsAsc, List<UUID> relatedBookingUnitIds) {
	}
}
