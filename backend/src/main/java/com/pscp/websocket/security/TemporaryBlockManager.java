package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import com.pscp.service.RedisConnectionService;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
public class TemporaryBlockManager {

    private final StringRedisTemplate redisTemplate;
    private final RedisConnectionService redisConnectionService;
    private final WebSocketSecurityProperties properties;
    private final WebSocketSecurityLogger securityLogger;
    private final Map<String, InMemoryBlock> inMemoryBlocks;

    public TemporaryBlockManager(StringRedisTemplate redisTemplate,
                                 RedisConnectionService redisConnectionService,
                                 WebSocketSecurityProperties properties,
                                 WebSocketSecurityLogger securityLogger) {
        this.redisTemplate = redisTemplate;
        this.redisConnectionService = redisConnectionService;
        this.properties = properties;
        this.securityLogger = securityLogger;
        this.inMemoryBlocks = new ConcurrentHashMap<>();
    }

    public boolean isBlocked(String ip) {
        return isBlocked("ip:" + ip, ip);
    }

    public boolean isBlocked(UUID userId, String ip) {
        return isBlocked("user:" + userId, ip);
    }

    public boolean isBlocked(String key, String ip) {
        if (redisConnectionService.isAvailable()) {
            try {
                String val = redisTemplate.opsForValue().get("ws:block:" + key);
                if (val != null) {
                    long remaining = Long.parseLong(val) - Instant.now().toEpochMilli();
                    return remaining > 0;
                }
                return false;
            } catch (Exception e) {
                securityLogger.logRedisDegradation("isBlocked", e.getMessage());
            }
        }
        InMemoryBlock block = inMemoryBlocks.get(key);
        if (block == null) return false;
        return block.expiresAt > System.currentTimeMillis();
    }

    public void recordFailure(String ip) {
        recordFailure("ip:" + ip, ip, null);
    }

    public void recordFailure(UUID userId, String ip) {
        recordFailure("user:" + userId, ip, userId);
    }

    private void recordFailure(String key, String ip, UUID userId) {
        int failCount = incrementFailCount(key);

        Duration blockDuration = resolveBlockDuration(failCount);
        if (blockDuration != null) {
            applyBlock(key, blockDuration);
            securityLogger.logTemporaryBan(key, key.startsWith("user:") ? "user" : "ip",
                blockDuration.toMinutes(), failCount, ip);
        }
    }

    public void clearFailures(String ip) {
        clearFailuresByKey("ip:" + ip);
    }

    public void clearFailures(UUID userId) {
        clearFailuresByKey("user:" + userId);
    }

    private void clearFailuresByKey(String key) {
        if (redisConnectionService.isAvailable()) {
            try {
                redisTemplate.delete("ws:fail:" + key);
                redisTemplate.delete("ws:block:" + key);
            } catch (Exception e) {
                securityLogger.logRedisDegradation("clearFailures", e.getMessage());
            }
        }
        inMemoryBlocks.remove(key);
    }

    private int incrementFailCount(String key) {
        if (redisConnectionService.isAvailable()) {
            try {
                Long count = redisTemplate.opsForValue().increment("ws:fail:" + key);
                if (count != null && count == 1) {
                    redisTemplate.expire("ws:fail:" + key, Duration.ofHours(24));
                }
                return count != null ? count.intValue() : 1;
            } catch (Exception e) {
                securityLogger.logRedisDegradation("incrementFailCount", e.getMessage());
            }
        }
        InMemoryBlock block = inMemoryBlocks.computeIfAbsent("fail:" + key, k -> new InMemoryBlock());
        synchronized (block) {
            if (block.expiresAt < System.currentTimeMillis()) {
                block.count.set(1);
                block.expiresAt = System.currentTimeMillis() + Duration.ofHours(24).toMillis();
            } else {
                block.count.incrementAndGet();
            }
            return block.count.get();
        }
    }

    private void applyBlock(String key, Duration duration) {
        long expiresAt = Instant.now().plus(duration).toEpochMilli();
        if (redisConnectionService.isAvailable()) {
            try {
                redisTemplate.opsForValue().set("ws:block:" + key,
                    String.valueOf(expiresAt),
                    duration);
            } catch (Exception e) {
                securityLogger.logRedisDegradation("applyBlock", e.getMessage());
            }
        }
        InMemoryBlock block = new InMemoryBlock();
        block.expiresAt = expiresAt;
        inMemoryBlocks.put(key, block);
    }

    private Duration resolveBlockDuration(int failCount) {
        WebSocketSecurityProperties.Block cfg = properties.getBlock();
        if (failCount >= cfg.getThreshold5()) return cfg.getDuration5();
        if (failCount >= cfg.getThreshold4()) return cfg.getDuration4();
        if (failCount >= cfg.getThreshold3()) return cfg.getDuration3();
        if (failCount >= cfg.getThreshold2()) return cfg.getDuration2();
        if (failCount >= cfg.getThreshold1()) return cfg.getDuration1();
        return null;
    }

    private static class InMemoryBlock {
        final AtomicInteger count = new AtomicInteger(1);
        volatile long expiresAt;
    }
}
