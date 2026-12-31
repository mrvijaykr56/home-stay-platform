package com.homestay.booking.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import com.homestay.booking.entity.BookingRefundEntity;

public interface BookingRefundRepository extends JpaRepository<BookingRefundEntity, UUID> {

	List<BookingRefundEntity> findByBookingId(UUID bookingId);
}
