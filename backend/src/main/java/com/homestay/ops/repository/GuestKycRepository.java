package com.homestay.ops.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.ops.entity.GuestKycEntity;

public interface GuestKycRepository extends JpaRepository<GuestKycEntity, UUID> {

	List<GuestKycEntity> findByBookingId(UUID bookingId);

	List<GuestKycEntity> findByBookingIdOrderByCreatedAtDesc(UUID bookingId);

	List<GuestKycEntity> findByBookingIdIn(List<UUID> bookingIds);
}
