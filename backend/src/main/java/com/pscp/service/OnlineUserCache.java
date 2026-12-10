package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Collections;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class OnlineUserCache {

    private static final Logger log = LoggerFactory.getLogger(OnlineUserCache.class);

    private static final String ONLINE_USERS_KEY = "vybe:online:users";
    private static final String USER_SESSION_KEY = "vybe:online:session:";
    private static final Duration ONLINE_TTL = Duration.ofMinutes(5);
    private static final Duration HEARTBEAT_TTL = Duration.ofMinutes(10);

    private final RedisTemplate<String, Object> redisTemplate;
    private final RedisConnectionService redisConnection;

    public OnlineUserCache(RedisTemplate<String, Object> redisTemplate,
                            RedisConnectionService redisConnection) {
        this.redisTemplate = redisTemplate;
        this.redisConnection = redisConnection;
    }

    public void userOnline(UUID userId, String sessionId) {
        if (!redisConnection.isAvailable()) return;
        try {
            redisTemplate.opsForSet().add(ONLINE_USERS_KEY, userId.toString());
            redisTemplate.opsForValue().set(
                    USER_SESSION_KEY + userId,
                    sessionId,
                    HEARTBEAT_TTL
            );
        } catch (Exception e) {
            log.warn("Redis online presence failed for user {}: {}", userId, e.getMessage());
        }
    }

    public void userOffline(UUID userId) {
        if (!redisConnection.isAvailable()) return;
        try {
            redisTemplate.opsForSet().remove(ONLINE_USERS_KEY, userId.toString());
            redisTemplate.delete(USER_SESSION_KEY + userId);
        } catch (Exception e) {
            log.warn("Redis offline presence failed for user {}: {}", userId, e.getMessage());
        }
    }

    public boolean isUserOnline(UUID userId) {
        if (!redisConnection.isAvailable()) return false;
        try {
            Boolean member = redisTemplate.opsForSet().isMember(ONLINE_USERS_KEY, userId.toString());
            return Boolean.TRUE.equals(member);
        } catch (Exception e) {
            log.warn("Redis online check failed for user {}: {}", userId, e.getMessage());
            return false;
        }
    }

    public Set<UUID> getOnlineUsers() {
        if (!redisConnection.isAvailable()) return Collections.emptySet();
        try {
            Set<Object> members = redisTemplate.opsForSet().members(ONLINE_USERS_KEY);
            if (members == null) return Collections.emptySet();
            return members.stream()
                    .map(o -> UUID.fromString(o.toString()))
                    .collect(Collectors.toSet());
        } catch (Exception e) {
            log.warn("Redis get online users failed: {}", e.getMessage());
            return Collections.emptySet();
        }
    }

    public void refreshHeartbeat(UUID userId) {
        if (!redisConnection.isAvailable()) return;
        try {
            redisTemplate.expire(USER_SESSION_KEY + userId, HEARTBEAT_TTL);
            redisTemplate.opsForSet().add(ONLINE_USERS_KEY, userId.toString());
            redisTemplate.expire(ONLINE_USERS_KEY, ONLINE_TTL);
        } catch (Exception e) {
            log.warn("Redis heartbeat refresh failed for user {}: {}", userId, e.getMessage());
        }
    }
}
