package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import com.pscp.service.RedisConnectionService;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class WebSocketRateLimiter {

    private static final String LUA_SCRIPT = """
        local key = KEYS[1]
        local now = tonumber(ARGV[1])
        local window = tonumber(ARGV[2])
        local limit = tonumber(ARGV[3])
        local ttl = tonumber(ARGV[4])
        local windowStart = now - window
        redis.call('ZREMRANGEBYSCORE', key, 0, windowStart)
        local count = redis.call('ZCARD', key)
        if count < limit then
            redis.call('ZADD', key, now, now .. ':' .. math.random())
            redis.call('PEXPIRE', key, ttl)
            return 1
        else
            return 0
        end
        """;

    private final StringRedisTemplate redisTemplate;
    private final RedisConnectionService redisConnectionService;
    private final WebSocketSecurityLogger securityLogger;
    private final Map<String, InMemoryWindow> inMemoryCounters;
    private final DefaultRedisScript<Long> script;

    public WebSocketRateLimiter(StringRedisTemplate redisTemplate,
                                RedisConnectionService redisConnectionService,
                                WebSocketSecurityProperties properties,
                                WebSocketSecurityLogger securityLogger) {
        this.redisTemplate = redisTemplate;
        this.redisConnectionService = redisConnectionService;
        this.securityLogger = securityLogger;
        this.inMemoryCounters = new ConcurrentHashMap<>();
        this.script = new DefaultRedisScript<>();
        this.script.setScriptText(LUA_SCRIPT);
        this.script.setResultType(Long.class);
    }

    public boolean tryAcquire(String key, int limit, Duration window, Duration redisTtl) {
        long now = Instant.now().toEpochMilli();
        long windowMs = window.toMillis();
        long ttlMs = redisTtl.toMillis();

        if (redisConnectionService.isAvailable()) {
            try {
                Long result = redisTemplate.execute(
                    script,
                    Collections.singletonList("ws:rl:" + key),
                    String.valueOf(now),
                    String.valueOf(windowMs),
                    String.valueOf(limit),
                    String.valueOf(ttlMs)
                );
                return result != null && result == 1;
            } catch (Exception e) {
                securityLogger.logRedisDegradation("tryAcquire", e.getMessage());
            }
        }

        return tryAcquireInMemory(key, limit, windowMs);
    }

    private boolean tryAcquireInMemory(String key, int limit, long windowMs) {
        long now = System.currentTimeMillis();
        InMemoryWindow win = inMemoryCounters.computeIfAbsent(key, k -> new InMemoryWindow(now));
        synchronized (win) {
            if (now - win.windowStart >= windowMs) {
                win.windowStart = now;
                win.count.set(1);
                return true;
            }
            long current = win.count.incrementAndGet();
            if (current > limit) {
                win.count.decrementAndGet();
                return false;
            }
            return true;
        }
    }

    // visible for testing
    void resetInMemory() {
        inMemoryCounters.clear();
    }

    public void cleanupInMemory() {
        long cutoff = System.currentTimeMillis() - 60_000;
        inMemoryCounters.entrySet().removeIf(e -> e.getValue().windowStart < cutoff);
    }

    private static class InMemoryWindow {
        final AtomicLong count = new AtomicLong(0);
        volatile long windowStart;

        InMemoryWindow(long windowStart) {
            this.windowStart = windowStart;
        }
    }
}
