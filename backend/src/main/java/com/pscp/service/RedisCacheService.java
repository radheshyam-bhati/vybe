package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Optional;

@Service
public class RedisCacheService {

    private static final Logger log = LoggerFactory.getLogger(RedisCacheService.class);

    private static final String CACHE_PREFIX = "vybe:cache:";

    private final RedisTemplate<String, Object> redisTemplate;
    private final RedisConnectionService redisConnection;

    public RedisCacheService(RedisTemplate<String, Object> redisTemplate,
                              RedisConnectionService redisConnection) {
        this.redisTemplate = redisTemplate;
        this.redisConnection = redisConnection;
    }

    public void put(String key, Object value, Duration ttl) {
        if (!redisConnection.isAvailable()) return;
        try {
            redisTemplate.opsForValue().set(CACHE_PREFIX + key, value, ttl);
        } catch (Exception e) {
            log.warn("Redis cache put failed for key {}: {}", key, e.getMessage());
            redisConnection.markUnavailable();
        }
    }

    public void put(String key, Object value) {
        put(key, value, Duration.ofMinutes(30));
    }

    @SuppressWarnings("unchecked")
    public <T> Optional<T> get(String key, Class<T> type) {
        if (!redisConnection.isAvailable()) return Optional.empty();
        try {
            Object value = redisTemplate.opsForValue().get(CACHE_PREFIX + key);
            if (value == null) return Optional.empty();
            if (type.isInstance(value)) {
                return Optional.of((T) value);
            }
            return Optional.empty();
        } catch (Exception e) {
            log.warn("Redis cache get failed for key {}: {}", key, e.getMessage());
            redisConnection.markUnavailable();
            return Optional.empty();
        }
    }

    public void evict(String key) {
        if (!redisConnection.isAvailable()) return;
        try {
            redisTemplate.delete(CACHE_PREFIX + key);
        } catch (Exception e) {
            log.warn("Redis cache evict failed for key {}: {}", key, e.getMessage());
        }
    }

    public void evictByPattern(String pattern) {
        if (!redisConnection.isAvailable()) return;
        try {
            var keys = redisTemplate.keys(CACHE_PREFIX + pattern);
            if (keys != null && !keys.isEmpty()) {
                redisTemplate.delete(keys);
            }
        } catch (Exception e) {
            log.warn("Redis cache evict by pattern failed: {}", e.getMessage());
        }
    }

    public boolean isAvailable() {
        return redisConnection.isAvailable();
    }
}
