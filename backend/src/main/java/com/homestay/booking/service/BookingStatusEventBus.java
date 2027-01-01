package com.homestay.booking.service;

import com.homestay.booking.dto.BookingStatusResponse;
import com.homestay.booking.enums.BookingStatus;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * In-memory SSE broadcaster pushing live booking confirmation updates immediately after transaction commit.
 */
@Component
public class BookingStatusEventBus {

	private static final long STREAM_TIMEOUT_MS = 25_000L;
	private final Map<String, CopyOnWriteArrayList<SseEmitter>> emittersByCode = new ConcurrentHashMap<>();

	public SseEmitter subscribe(String bookingCode, BookingStatusResponse snapshot) {
		String key = normalizeCode(bookingCode);
		SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
		if (snapshot.status() != BookingStatus.PENDING) {
			sendAndCompleteTerminal(emitter, snapshot);
			return emitter;
		}
		List<SseEmitter> list = emittersByCode.computeIfAbsent(key, ignored -> new CopyOnWriteArrayList<>());
		list.add(emitter);
		Runnable cleanup = () -> removeEmitter(key, emitter);
		emitter.onCompletion(cleanup);
		emitter.onTimeout(cleanup);
		emitter.onError(ex -> cleanup.run());
		try {
			emitter.send(SseEmitter.event()
					.name("status")
					.data(snapshot, MediaType.APPLICATION_JSON));
		}
		catch (IOException ex) {
			removeEmitter(key, emitter);
		}
		return emitter;
	}

	public void publish(BookingStatusResponse payload) {
		String key = normalizeCode(payload.bookingCode());
		List<SseEmitter> list = emittersByCode.get(key);
		if (list == null || list.isEmpty()) {
			return;
		}
		for (SseEmitter emitter : list) {
			if (payload.status() != BookingStatus.PENDING) {
				sendAndCompleteTerminal(emitter, payload);
				removeEmitter(key, emitter);
			}
			else {
				try {
					emitter.send(SseEmitter.event()
							.name("status")
							.data(payload, MediaType.APPLICATION_JSON));
				}
				catch (IOException ex) {
					removeEmitter(key, emitter);
				}
			}
		}
	}

	private static void sendAndCompleteTerminal(SseEmitter emitter, BookingStatusResponse payload) {
		try {
			emitter.send(SseEmitter.event()
					.name("status")
					.data(payload, MediaType.APPLICATION_JSON));
			emitter.complete();
		}
		catch (IOException ex) {
			emitter.completeWithError(ex);
		}
	}

	private void removeEmitter(String key, SseEmitter emitter) {
		List<SseEmitter> list = emittersByCode.get(key);
		if (list != null) {
			list.remove(emitter);
			if (list.isEmpty()) {
				emittersByCode.remove(key, list);
			}
		}
	}

	private static String normalizeCode(String code) {
		return code != null ? code.trim().toUpperCase(Locale.ROOT) : "";
	}
}
