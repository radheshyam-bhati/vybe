package com.pscp.websocket.security;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Component
public class WebSocketSecurityLogger {

    private static final Logger log = LoggerFactory.getLogger("WebSocketSecurity");
    private final ObjectMapper mapper;

    public WebSocketSecurityLogger() {
        this.mapper = new ObjectMapper();
        mapper.registerModule(new JavaTimeModule());
        mapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    }

    public void logUpgradeSuccess(String sessionId, UUID userId, String ip, String path) {
        log.info(toJson("upgrade_success", Map.of(
            "sessionId", sessionId,
            "userId", userId != null ? userId.toString() : null,
            "ip", ip,
            "path", path
        )));
    }

    public void logUpgradeRejected(String reason, String ip, String path, String sessionId) {
        log.warn(toJson("upgrade_rejected", Map.of(
            "reason", reason,
            "ip", ip,
            "path", path,
            "sessionId", sessionId
        )));
    }

    public void logInvalidSession(String ip, String path, String detail) {
        log.warn(toJson("invalid_session", Map.of(
            "ip", ip,
            "path", path,
            "detail", detail
        )));
    }

    public void logExpiredSession(String ip, String path) {
        log.warn(toJson("expired_session", Map.of(
            "ip", ip,
            "path", path
        )));
    }

    public void logRateLimitViolation(String key, String type, String ip, UUID userId, long currentCount, long limit) {
        log.warn(toJson("rate_limit_violation", Map.of(
            "key", key,
            "type", type,
            "ip", ip,
            "userId", userId != null ? userId.toString() : null,
            "currentCount", currentCount,
            "limit", limit
        )));
    }

    public void logTemporaryBan(String target, String type, long durationMinutes, int failCount, String ip) {
        log.warn(toJson("temporary_ban", Map.of(
            "target", target,
            "type", type,
            "durationMinutes", durationMinutes,
            "failCount", failCount,
            "ip", ip
        )));
    }

    public void logOriginViolation(String origin, String host, String ip, String path) {
        log.warn(toJson("origin_violation", Map.of(
            "origin", origin,
            "host", host,
            "ip", ip,
            "path", path
        )));
    }

    public void logConnectionFlood(String ip, String path) {
        log.warn(toJson("connection_flood", Map.of(
            "ip", ip,
            "path", path
        )));
    }

    public void logUnexpectedDisconnect(String sessionId, UUID userId, String ip, String reason) {
        log.info(toJson("unexpected_disconnect", Map.of(
            "sessionId", sessionId,
            "userId", userId != null ? userId.toString() : null,
            "ip", ip,
            "reason", reason
        )));
    }

    public void logMessageFlood(String sessionId, UUID userId, String messageType, String ip) {
        log.warn(toJson("message_flood", Map.of(
            "sessionId", sessionId,
            "userId", userId != null ? userId.toString() : null,
            "messageType", messageType,
            "ip", ip
        )));
    }

    public void logConnectionLimitExceeded(String type, String key, int limit, String ip, UUID userId) {
        log.warn(toJson("connection_limit_exceeded", Map.of(
            "type", type,
            "key", key,
            "limit", limit,
            "ip", ip,
            "userId", userId != null ? userId.toString() : null
        )));
    }

    public void logConnectionClosed(String sessionId, UUID userId, String ip, String reason) {
        log.info(toJson("connection_closed", Map.of(
            "sessionId", sessionId,
            "userId", userId != null ? userId.toString() : null,
            "ip", ip,
            "reason", reason
        )));
    }

    public void logRedisDegradation(String operation, String detail) {
        log.warn(toJson("redis_degradation", Map.of(
            "operation", operation,
            "detail", detail
        )));
    }

    private String toJson(String event, Map<String, Object> data) {
        try {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("timestamp", Instant.now().toString());
            entry.put("event", event);
            String reqId = MDC.get("requestId");
            if (reqId != null) entry.put("requestId", reqId);
            // Map.of() above rejects null values, so callers may pass null
            // placeholders (e.g. sessionId on a rejected upgrade). Skip nulls
            // here instead of crashing the handshake with an NPE.
            data.forEach((key, value) -> {
                if (value != null) entry.put(key, value);
            });
            return mapper.writeValueAsString(entry);
        } catch (JsonProcessingException e) {
            return "{\"event\":\"" + event + "\"}";
        }
    }
}
