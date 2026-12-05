package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import com.pscp.service.RedisConnectionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class WebSocketMessageRateLimiter {

    private static final Logger log = LoggerFactory.getLogger(WebSocketMessageRateLimiter.class);

    private final StringRedisTemplate redisTemplate;
    private final RedisConnectionService redisConnectionService;
    private final WebSocketSecurityProperties properties;
    private final Map<String, InMemoryCounter> inMemoryCounters;

    public WebSocketMessageRateLimiter(StringRedisTemplate redisTemplate,
                                       RedisConnectionService redisConnectionService,
                                       WebSocketSecurityProperties properties) {
        this.redisTemplate = redisTemplate;
        this.redisConnectionService = redisConnectionService;
        this.properties = properties;
        this.inMemoryCounters = new ConcurrentHashMap<>();
    }

    public boolean allowMessage(UUID userId, String messageType, String sessionId) {
        int limit = getLimitForType(messageType);
        if (limit <= 0) return true;

        long windowMs = 1000;

        String key = "ws:msg:" + userId + ":" + messageType;

        if (redisConnectionService.isAvailable()) {
            try {
                Long count = redisTemplate.opsForValue().increment(key);
                if (count != null) {
                    if (count == 1) {
                        redisTemplate.expire(key, Duration.ofMillis(windowMs * 2));
                    }
                    return count <= limit;
                }
            } catch (Exception e) {
                log.warn("Redis unavailable for message rate limiting, falling back to in-memory: {}", e.getMessage());
            }
        }

        return allowInMemory(key, limit, windowMs);
    }

    private boolean allowInMemory(String key, int limit, long windowMs) {
        long now = System.currentTimeMillis();
        InMemoryCounter counter = inMemoryCounters.computeIfAbsent(key, k -> new InMemoryCounter(now));
        synchronized (counter) {
            if (now - counter.windowStart >= windowMs) {
                counter.windowStart = now;
                counter.count.set(1);
                return true;
            }
            long current = counter.count.incrementAndGet();
            if (current > limit) {
                counter.count.decrementAndGet();
                return false;
            }
            return true;
        }
    }

    private int getLimitForType(String messageType) {
        WebSocketSecurityProperties.Message cfg = properties.getRateLimit().getMessage();
        return switch (messageType) {
            case "message.send" -> cfg.getChatPerSecond();
            case "typing" -> cfg.getTypingPerSecond();
            case "presence" -> cfg.getPresencePerSecond();
            case "message.read" -> cfg.getReadReceiptPerSecond();
            case "ice_candidate" -> cfg.getIceCandidatePerSecond();
            case "sdp_offer" -> cfg.getSdpOfferPerSecond();
            case "sdp_answer" -> cfg.getSdpAnswerPerSecond();
            case "ping" -> cfg.getPingPerSecond();
            default -> {
                if (messageType != null && (messageType.startsWith("group.") || messageType.startsWith("peer."))) {
                    yield cfg.getSignalingPerSecond();
                }
                yield cfg.getSignalingPerSecond();
            }
        };
    }

    public void cleanupInMemory() {
        long cutoff = System.currentTimeMillis() - 5000;
        inMemoryCounters.entrySet().removeIf(e -> e.getValue().windowStart < cutoff);
    }

    private static class InMemoryCounter {
        final AtomicLong count = new AtomicLong(0);
        volatile long windowStart;

        InMemoryCounter(long windowStart) {
            this.windowStart = windowStart;
        }
    }
}
