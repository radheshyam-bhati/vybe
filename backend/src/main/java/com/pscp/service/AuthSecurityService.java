package com.pscp.service;

import com.pscp.entity.SecurityAuditLog;
import com.pscp.repository.SecurityAuditLogRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class AuthSecurityService {

    private static final Logger log = LoggerFactory.getLogger(AuthSecurityService.class);

    private static final String IP_PREFIX = "ip:";
    private static final String FAIL_PREFIX = "fail:";
    private static final String LOCK_PREFIX = "lock:";
    private static final String DELAY_PREFIX = "delay:";

    private final Map<String, AtomicInteger> ipCounters = new ConcurrentHashMap<>();
    private final Map<String, Long> ipWindows = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> failCounters = new ConcurrentHashMap<>();
    private final Map<String, Long> lockExpiry = new ConcurrentHashMap<>();
    private final Map<String, Long> delayUntil = new ConcurrentHashMap<>();

    private final SecurityAuditLogRepository auditLogRepository;
    private final SecurityLogger securityLogger;

    @Value("${vybe.auth.rate-limit.max-attempts:10}")
    private int maxAttemptsPerWindow;

    @Value("${vybe.auth.rate-limit.window-seconds:60}")
    private int rateLimitWindowSeconds;

    @Value("${vybe.auth.lockout.max-failures:5}")
    private int maxFailures;

    @Value("${vybe.auth.lockout.duration-minutes:15}")
    private int lockoutDurationMinutes;

    @Value("${vybe.auth.backoff.max-delay-seconds:30}")
    private int maxBackoffSeconds;

    public AuthSecurityService(SecurityAuditLogRepository auditLogRepository,
                               SecurityLogger securityLogger) {
        this.auditLogRepository = auditLogRepository;
        this.securityLogger = securityLogger;
    }

    public boolean isIpRateLimited(String ip, String endpoint) {
        String key = IP_PREFIX + ip;
        long now = System.currentTimeMillis() / 1000L;
        long windowStart = ipWindows.getOrDefault(key, now);

        if (now - windowStart >= rateLimitWindowSeconds) {
            ipWindows.put(key, now);
            ipCounters.put(key, new AtomicInteger(1));
            return false;
        }

        int count = ipCounters.getOrDefault(key, new AtomicInteger(0)).incrementAndGet();
        if (count > maxAttemptsPerWindow) {
            securityLogger.log("RATE_LIMIT_EXCEEDED", null, null, ip, null, endpoint);
            saveAuditLog("RATE_LIMIT_EXCEEDED", null, null, ip, null);
            return true;
        }
        return false;
    }

    public int getFailedAttempts(String userId) {
        String key = FAIL_PREFIX + userId;
        return failCounters.getOrDefault(key, new AtomicInteger(0)).get();
    }

    public boolean isAccountLocked(String userId) {
        String key = LOCK_PREFIX + userId;
        Long expiry = lockExpiry.get(key);
        if (expiry == null) return false;
        if (System.currentTimeMillis() >= expiry) {
            lockExpiry.remove(key);
            failCounters.remove(FAIL_PREFIX + userId);
            return false;
        }
        return true;
    }

    public long getLockTimeRemainingSeconds(String userId) {
        String key = LOCK_PREFIX + userId;
        Long expiry = lockExpiry.get(key);
        if (expiry == null) return 0;
        long remaining = (expiry - System.currentTimeMillis()) / 1000;
        return Math.max(0, remaining);
    }

    public record LockCheckResult(boolean locked, long remainingSeconds) {}

    public LockCheckResult checkAccountLock(String userId) {
        return new LockCheckResult(isAccountLocked(userId), getLockTimeRemainingSeconds(userId));
    }

    public void recordFailedAttempt(String userId, String email, String ip, String userAgent, String endpoint) {
        String key = FAIL_PREFIX + userId;
        int attempts = failCounters.getOrDefault(key, new AtomicInteger(0)).incrementAndGet();
        log.debug("Failed login attempt {} for user {}", attempts, userId);

        securityLogger.log("LOGIN_FAILED", email, UUID.fromString(userId), ip, userAgent, endpoint);
        saveAuditLog("LOGIN_FAILED", UUID.fromString(userId), email, ip, userAgent);

        if (attempts >= maxFailures) {
            lockAccount(userId, email, ip, userAgent);
        }
    }

    public void lockAccount(String userId, String email, String ip, String userAgent) {
        String key = LOCK_PREFIX + userId;
        long expiry = System.currentTimeMillis() + (lockoutDurationMinutes * 60 * 1000L);
        lockExpiry.put(key, expiry);

        securityLogger.log("ACCOUNT_LOCKED", email, UUID.fromString(userId), ip, userAgent, "/api/auth/login");
        saveAuditLog("ACCOUNT_LOCKED", UUID.fromString(userId), email, ip, userAgent);

        log.warn("Account {} locked until {}", userId, Instant.ofEpochMilli(expiry));
    }

    public void unlockAccount(String userId) {
        String failKey = FAIL_PREFIX + userId;
        String lockKey = LOCK_PREFIX + userId;
        String delayKey = DELAY_PREFIX + userId;

        failCounters.remove(failKey);
        lockExpiry.remove(lockKey);
        delayUntil.remove(delayKey);

        securityLogger.log("ACCOUNT_UNLOCKED", null, UUID.fromString(userId), null, null, null);
        saveAuditLog("ACCOUNT_UNLOCKED", UUID.fromString(userId), null, null, null);
    }

    public boolean requiresBackoff(String userId) {
        String key = DELAY_PREFIX + userId;
        Long until = delayUntil.get(key);
        if (until == null) return false;
        return System.currentTimeMillis() < until;
    }

    public long getRequiredBackoffMillis(String userId) {
        String key = DELAY_PREFIX + userId;
        Long until = delayUntil.get(key);
        if (until == null) return 0;
        long remaining = until - System.currentTimeMillis();
        return Math.max(0, remaining);
    }

    public void applyProgressiveBackoff(String userId) {
        String key = DELAY_PREFIX + userId;
        int attempts = failCounters.getOrDefault(FAIL_PREFIX + userId, new AtomicInteger(0)).get();

        long delaySeconds;
        if (attempts <= 1) delaySeconds = 0;
        else delaySeconds = (long) Math.pow(2, attempts - 2);
        delaySeconds = Math.min(delaySeconds, maxBackoffSeconds);

        if (delaySeconds > 0) {
            delayUntil.put(key, System.currentTimeMillis() + (delaySeconds * 1000));
            log.debug("Progressive backoff {}s for user {}", delaySeconds, userId);
        }
    }

    public void resetOnSuccess(String userId) {
        failCounters.remove(FAIL_PREFIX + userId);
        delayUntil.remove(DELAY_PREFIX + userId);
    }

    private void saveAuditLog(String eventType, UUID userId, String email, String ip, String userAgent) {
        try {
            auditLogRepository.save(new SecurityAuditLog(eventType, userId, email, ip, userAgent));
        } catch (Exception e) {
            log.error("Failed to persist security audit log: {}", e.getMessage());
        }
    }

    public void setMaxFailures(int maxFailures) {
        this.maxFailures = maxFailures;
    }

    public void setLockoutDurationMinutes(int lockoutDurationMinutes) {
        this.lockoutDurationMinutes = lockoutDurationMinutes;
    }

    public int getMaxFailures() {
        return maxFailures;
    }

    public int getLockoutDurationMinutes() {
        return lockoutDurationMinutes;
    }
}
