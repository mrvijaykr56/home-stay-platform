package com.homestay.booking.service;

import com.homestay.catalog.repository.UnitRepository;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.BookingRepository;

@Component
public class HoldExpirySweeper {

	private static final Logger log = LoggerFactory.getLogger(HoldExpirySweeper.class);

	private final BookingRepository bookingRepository;
	private final UnitRepository unitRepository;
	private final LeafUnitResolver leafUnitResolver;
	private final RedisLeafUnitLockService redisLockService;
	private final TransactionTemplate transactionTemplate;

	public HoldExpirySweeper(
			BookingRepository bookingRepository,
			TransactionTemplate transactionTemplate) {
		this(bookingRepository, null, null, null, transactionTemplate);
	}

	@Autowired
	public HoldExpirySweeper(
			BookingRepository bookingRepository,
			UnitRepository unitRepository,
			LeafUnitResolver leafUnitResolver,
			RedisLeafUnitLockService redisLockService,
			TransactionTemplate transactionTemplate) {
		this.bookingRepository = bookingRepository;
		this.unitRepository = unitRepository;
		this.leafUnitResolver = leafUnitResolver;
		this.redisLockService = redisLockService;
		this.transactionTemplate = transactionTemplate;
	}

	@Scheduled(fixedDelayString = "${app.booking.expiry-sweep-ms:120000}")
	public int expireStaleHolds() {
		List<BookingEntity> expired = bookingRepository.findByStatusAndExpiresAtBefore(
				BookingStatus.PENDING, Instant.now());
		int count = 0;
		for (BookingEntity candidate : expired) {
			try {
				Boolean updated = transactionTemplate.execute(status -> {
					BookingEntity locked = bookingRepository.findByIdForUpdate(candidate.getId()).orElse(null);
					if (locked == null || locked.getStatus() != BookingStatus.PENDING) {
						return false;
					}
					locked.setStatus(BookingStatus.EXPIRED);
					bookingRepository.save(locked);

					if (unitRepository != null && leafUnitResolver != null && redisLockService != null) {
						unitRepository.findById(locked.getUnitId()).ifPresent(unit -> {
							LeafUnitResolver.ResolvedLeafUnits resolved = leafUnitResolver.resolve(unit);
							boolean activeHoldExists = bookingRepository.existsActiveOverlappingHoldExcluding(
									locked.getId(), resolved.relatedBookingUnitIds(),
									locked.getCheckIn(), locked.getCheckOut());
							if (!activeHoldExists && TransactionSynchronizationManager.isActualTransactionActive()) {
								TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
									@Override
									public void afterCommit() {
										redisLockService.forceReleaseKeys(
												resolved.leafRoomIdsAsc(), locked.getCheckIn(), locked.getCheckOut());
									}
								});
							}
						});
					}
					return true;
				});
				if (Boolean.TRUE.equals(updated)) {
					count++;
				}
			}
			catch (RuntimeException ex) {
				log.warn("Failed to expire stale hold bookingId={}", candidate.getId(), ex);
			}
		}
		if (count > 0) {
			log.info("Expired {} stale PENDING booking holds", count);
		}
		return count;
	}
}
