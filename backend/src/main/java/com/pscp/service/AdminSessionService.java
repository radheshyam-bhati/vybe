package com.pscp.service;

import com.pscp.entity.Admin;
import com.pscp.entity.AdminSession;
import com.pscp.repository.AdminSessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Service
public class AdminSessionService {

    private static final Logger log = LoggerFactory.getLogger(AdminSessionService.class);
    private static final int TOKEN_BYTES = 32;
    private static final int IDLE_TIMEOUT_MINUTES = 30;
    private static final int ABSOLUTE_TIMEOUT_HOURS = 12;

    private final AdminSessionRepository sessionRepository;

    public AdminSessionService(AdminSessionRepository sessionRepository) {
        this.sessionRepository = sessionRepository;
    }

    /**
     * Create a new session for the given admin and return the raw token.
     * The raw token is returned to the client. Only the SHA-256 hash is stored.
     */
    @Transactional
    public String createSession(Admin admin, String ipAddress, String userAgent) {
        byte[] tokenBytes = new byte[TOKEN_BYTES];
        new SecureRandom().nextBytes(tokenBytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        String tokenHash = hashToken(rawToken);

        AdminSession session = new AdminSession();
        session.setAdmin(admin);
        session.setSessionTokenHash(tokenHash);
        session.setIpAddress(ipAddress);
        session.setUserAgent(userAgent);
        session.setExpiresAt(Instant.now().plusSeconds(ABSOLUTE_TIMEOUT_HOURS * 3600));

        sessionRepository.save(session);

        log.info("Session created for admin: {}", admin.getUser().getUsername());
        return rawToken;
    }

    /**
     * Validate a session token. Returns the Admin if valid, null otherwise.
     * Updates last activity on valid access.
     */
    @Transactional
    public Admin validateSession(String rawToken) {
        String tokenHash = hashToken(rawToken);
        var opt = sessionRepository.findBySessionTokenHash(tokenHash);

        if (opt.isEmpty()) {
            log.warn("Session not found");
            return null;
        }

        AdminSession session = opt.get();
        Instant now = Instant.now();

        // Check absolute timeout
        if (now.isAfter(session.getExpiresAt())) {
            log.warn("Session expired (absolute timeout)");
            sessionRepository.delete(session);
            return null;
        }

        // Check idle timeout (30 minutes)
        if (session.getLastActivity() != null) {
            long idleMinutes = java.time.Duration.between(session.getLastActivity(), now).toMinutes();
            if (idleMinutes > IDLE_TIMEOUT_MINUTES) {
                log.warn("Session expired (idle timeout)");
                sessionRepository.delete(session);
                return null;
            }
        }

        // Update last activity
        session.setLastActivity(now);
        sessionRepository.save(session);

        // Check revoked
        if (session.isRevoked()) {
            log.warn("Session revoked");
            return null;
        }

        Admin admin = session.getAdmin();

        // Check admin active
        if (!admin.isActive()) {
            log.warn("Admin account inactive");
            sessionRepository.delete(session);
            return null;
        }

        return admin;
    }

    /**
     * Revoke all sessions for an admin.
     */
    @Transactional
    public void revokeAllSessions(UUID adminId) {
        sessionRepository.deleteByAdminId(adminId);
        log.info("All sessions revoked for admin: {}", adminId);
    }

    /**
     * Revoke a single session by its raw token.
     */
    @Transactional
    public void revokeSession(String rawToken) {
        String tokenHash = hashToken(rawToken);
        sessionRepository.findBySessionTokenHash(tokenHash).ifPresent(session -> {
            session.setRevoked(true);
            sessionRepository.save(session);
            log.info("Session revoked");
        });
    }

    /**
     * Clean up expired sessions. Runs every hour.
     */
    @Scheduled(fixedRateString = "${session.cleanup.interval:3600000}")
    @Transactional
    public void cleanupExpiredSessions() {
        int deleted = sessionRepository.deleteByExpiresAtBefore(Instant.now());
        if (deleted > 0) {
            log.info("Cleaned up {} expired sessions", deleted);
        }
    }

    private String hashToken(String token) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            throw new RuntimeException("Failed to hash session token", e);
        }
    }
}
