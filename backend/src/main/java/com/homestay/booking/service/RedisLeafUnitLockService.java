package com.homestay.booking.service;

import com.homestay.common.exception.ConflictException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

/**
 * Distributed Redis checkout lock acquiring per-night keys for leaf ROOM units sorted by unit_id ASC.
 * Half-open [checkIn, checkOut) nights ensure same-day turnover never collides.
 */
@Service
public class RedisLeafUnitLockService {

	private static final DefaultRedisScript<Long> COMPARE_AND_DELETE_SCRIPT = new DefaultRedisScript<>(
			"""
			if redis.call('get', KEYS[1]) == ARGV[1] then
			    return redis.call('del', KEYS[1])
			end
			return 0
			""",
			Long.class
	);

	private final StringRedisTemplate redisTemplate;

	public RedisLeafUnitLockService(StringRedisTemplate redisTemplate) {
		this.redisTemplate = redisTemplate;
	}

	public LockHandle acquireLocks(
			List<UUID> leafRoomIds,
			LocalDate checkIn,
			LocalDate checkOut,
			Duration ttl) {
		List<UUID> sortedRoomIds = leafRoomIds.stream()
				.sorted(Comparator.comparing(UUID::toString))
				.toList();
		String lockToken = UUID.randomUUID().toString();
		List<String> acquiredKeys = new ArrayList<>();

		try {
			for (UUID roomId : sortedRoomIds) {
				LocalDate night = checkIn;
				while (night.isBefore(checkOut)) {
					String key = lockKey(roomId, night);
					Boolean acquired = redisTemplate.opsForValue().setIfAbsent(key, lockToken, ttl);
					if (!Boolean.TRUE.equals(acquired)) {
						releaseOwnedKeys(acquiredKeys, lockToken);
						throw new ConflictException("UNIT_HOLD_CONFLICT",
								"Selected dates are currently held or unavailable for booking");
					}
					acquiredKeys.add(key);
					night = night.plusDays(1);
				}
			}
			return new LockHandle(acquiredKeys, lockToken);
		}
		catch (RuntimeException ex) {
			releaseOwnedKeys(acquiredKeys, lockToken);
			throw ex;
		}
	}

	public void releaseOwnedKeys(List<String> keys, String lockToken) {
		for (String key : keys) {
			redisTemplate.execute(COMPARE_AND_DELETE_SCRIPT, List.of(key), lockToken);
		}
	}

	public void forceReleaseKeys(List<UUID> leafRoomIds, LocalDate checkIn, LocalDate checkOut) {
		List<String> keys = new ArrayList<>();
		for (UUID roomId : leafRoomIds) {
			LocalDate night = checkIn;
			while (night.isBefore(checkOut)) {
				keys.add(lockKey(roomId, night));
				night = night.plusDays(1);
			}
		}
		if (!keys.isEmpty()) {
			redisTemplate.delete(keys);
		}
	}

	public static String lockKey(UUID roomId, LocalDate night) {
		return "lock:unit:" + roomId + ":" + night;
	}

	public record LockHandle(List<String> keys, String token) {
	}
}
