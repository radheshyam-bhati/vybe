package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class RedisRateLimitService {

    private static final Logger log = LoggerFactory.getLogger(RedisRateLimitService.class);

    private static final String RATE_LIMIT_PREFIX = "vybe:ratelimit:";
    private static final String LOCKOUT_PREFIX = "vybe:lockout:";
    private static final String FAIL_PREFIX = "vybe:fail:";
    private static final String BACKOFF_PREFIX = "vybe:backoff:";

    private final RedisTemplate<String, Object> redisTemplate;
    private final RedisConnectionService redisConnection;

    private final Map<String, AtomicInteger> fallbackCounters = new ConcurrentHashMap<>();
    private final Map<String, Long> fallbackWindows = new ConcurrentHashMap<>();
    private final Map<String, Long> fallbackLockExpiry = new ConcurrentHashMap<>();

    private volatile boolean redisAvailable = true;

    public RedisRateLimitService(RedisTemplate<String, Object> redisTemplate,
                                  RedisConnectionService redisConnection) {
        this.redisTemplate = redisTemplate;
        this.redisConnection = redisConnection;
        this.redisAvailable = redisConnection.isAvailable();
    }

    public boolean isRateLimited(String key, int maxRequests, long windowSeconds) {
        if (redisAvailable) {
            try {
                String redisKey = RATE_LIMIT_PREFIX + key;
                Long count = redisTemplate.opsForValue().increment(redisKey);
                if (count == null) count = 1L;
                if (count == 1) {
                    redisTemplate.expire(redisKey, Duration.ofSeconds(windowSeconds));
                }
                if (count > maxRequests) {
                    return true;
                }
                redisConnection.markAvailable();
                return false;
            } catch (Exception e) {
                log.warn("Redis rate limit check failed, falling back to in-memory: {}", e.getMessage());
                redisAvailable = false;
            }
        }

        return fallbackIsRateLimited(key, maxRequests, windowSeconds);
    }

    private synchronized boolean fallbackIsRateLimited(String key, int maxRequests, long windowSeconds) {
        long now = System.currentTimeMillis() / 1000L;
        long windowStart = fallbackWindows.getOrDefault(key, now);

        if (now - windowStart >= windowSeconds) {
            fallbackWindows.put(key, now);
            fallbackCounters.put(key, new AtomicInteger(1));
            return false;
        }

        int count = fallbackCounters.getOrDefault(key, new AtomicInteger(0)).incrementAndGet();
        return count > maxRequests;
    }

    public void recordFailedAttempt(String userId) {
        String key = FAIL_PREFIX + userId;
        if (redisAvailable) {
            try {
                redisTemplate.opsForValue().increment(key);
                redisTemplate.expire(key, Duration.ofHours(1));
            } catch (Exception e) {
                log.warn("Redis record failed attempt failed: {}", e.getMessage());
                redisAvailable = false;
            }
        }
    }

    public int getFailedAttempts(String userId) {
        String key = FAIL_PREFIX + userId;
        if (redisAvailable) {
            try {
                Object val = redisTemplate.opsForValue().get(key);
                if (val instanceof Integer i) return i;
                if (val instanceof Long l) return l.intValue();
                return 0;
            } catch (Exception e) {
                redisAvailable = false;
            }
        }
        return 0;
    }

    public void setLockout(String userId, Duration duration) {
        String key = LOCKOUT_PREFIX + userId;
        if (redisAvailable) {
            try {
                redisTemplate.opsForValue().set(key, "locked", duration);
            } catch (Exception e) {
                redisAvailable = false;
            }
        } else {
            fallbackLockExpiry.put(userId, System.currentTimeMillis() + duration.toMillis());
        }
    }

    public boolean isLocked(String userId) {
        String key = LOCKOUT_PREFIX + userId;
        if (redisAvailable) {
            try {
                return Boolean.TRUE.equals(redisTemplate.hasKey(key));
            } catch (Exception e) {
                redisAvailable = false;
            }
        }
        Long expiry = fallbackLockExpiry.get(userId);
        if (expiry == null) return false;
        if (System.currentTimeMillis() >= expiry) {
            fallbackLockExpiry.remove(userId);
            return false;
        }
        return true;
    }

    public void clearUser(String userId) {
        if (redisAvailable) {
            try {
                redisTemplate.delete(FAIL_PREFIX + userId);
                redisTemplate.delete(LOCKOUT_PREFIX + userId);
                redisTemplate.delete(BACKOFF_PREFIX + userId);
            } catch (Exception e) {
                redisAvailable = false;
            }
        }
        fallbackCounters.remove(userId);
        fallbackLockExpiry.remove(userId);
    }

    /**
     * Try to acquire a rate limit slot (returns true if allowed, false if rate limited)
     * Uses sliding window with Redis or in-memory fallback
     */
    public boolean tryAcquire(String key, int maxRequests, long windowMillis) {
        if (redisAvailable) {
            try {
                String redisKey = RATE_LIMIT_PREFIX + key;
                Long count = redisTemplate.opsForValue().increment(redisKey);
                if (count == null) count = 1L;
                if (count == 1) {
                    redisTemplate.expire(redisKey, Duration.ofMillis(windowMillis));
                }
                if (count > maxRequests) {
                    // Decrement since we're over limit
                    redisTemplate.opsForValue().decrement(redisKey);
                    return false;
                }
                redisConnection.markAvailable();
                return true;
            } catch (Exception e) {
                log.warn("Redis tryAcquire failed, falling back to in-memory: {}", e.getMessage());
                redisAvailable = false;
            }
        }

        return fallbackTryAcquire(key, maxRequests, windowMillis);
    }

    private synchronized boolean fallbackTryAcquire(String key, int maxRequests, long windowMillis) {
        long now = System.currentTimeMillis();
        long windowStart = fallbackWindows.getOrDefault(key, now);

        if (now - windowStart >= windowMillis) {
            fallbackWindows.put(key, now);
            fallbackCounters.put(key, new AtomicInteger(1));
            return true;
        }

        int count = fallbackCounters.getOrDefault(key, new AtomicInteger(0)).incrementAndGet();
        if (count > maxRequests) {
            // Decrement since we're over limit
            fallbackCounters.get(key).decrementAndGet();
            return false;
        }
        return true;
    }
}
