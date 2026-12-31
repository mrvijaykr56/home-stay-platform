package com.homestay.ops.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.ops.entity.BookingInspectionPhotoEntity;

public interface BookingInspectionPhotoRepository extends JpaRepository<BookingInspectionPhotoEntity, UUID> {

	List<BookingInspectionPhotoEntity> findByBookingIdOrderByCreatedAtAsc(UUID bookingId);
}
