package com.homestay.ops.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.ops.entity.PropertyCaretakerEntity;
import com.homestay.ops.entity.PropertyCaretakerId;

public interface PropertyCaretakerRepository extends JpaRepository<PropertyCaretakerEntity, PropertyCaretakerId> {

	List<PropertyCaretakerEntity> findByIdPropertyId(UUID propertyId);

	List<PropertyCaretakerEntity> findByIdCaretakerId(UUID caretakerId);

	boolean existsByIdPropertyIdAndIdCaretakerId(UUID propertyId, UUID caretakerId);
}
