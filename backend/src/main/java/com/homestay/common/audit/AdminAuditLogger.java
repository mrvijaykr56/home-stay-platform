package com.homestay.common.audit;

import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
public class AdminAuditLogger {

	private static final Logger log = LoggerFactory.getLogger(AdminAuditLogger.class);

	public void logMutation(UUID actorUserId, String action, String entityType, UUID entityId) {
		log.info("AUDIT action={} entityType={} entityId={} actorUserId={} timestamp={}",
				sanitize(action), sanitize(entityType), entityId, actorUserId, Instant.now());
	}

	private static String sanitize(String value) {
		return value == null ? "" : value.replace('\r', '_').replace('\n', '_');
	}
}
