package com.pscp.service;

import com.pscp.entity.Device;
import com.pscp.entity.Session;
import com.pscp.entity.User;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class SessionService {

    private static final Logger log = LoggerFactory.getLogger(SessionService.class);
    private static final int TOKEN_BYTES = 32;
    private static final int SESSION_DURATION_DAYS = 30;

    private static final String PLACEHOLDER_DEVICE_PREFIX = "placeholder-";

    private final SessionRepository sessionRepository;
    private final DeviceRepository deviceRepository;

    public SessionService(SessionRepository sessionRepository,
                          DeviceRepository deviceRepository) {
        this.sessionRepository = sessionRepository;
        this.deviceRepository = deviceRepository;
    }

    /**
     * Create a new session for the given user.
     *
     * @param user      the authenticated user
     * @param device    the user's device (may be null for legacy auth flows;
     *                  a placeholder device will be created automatically)
     * @param ipAddress client IP address
     * @param userAgent client User-Agent header
     * @return the raw session token (base64-encoded 32 random bytes)
     */
    @Transactional
    public String createSession(User user, Device device, String ipAddress, String userAgent) {
        // If no device is provided, create a placeholder device to satisfy
        // the FK constraint (when device_id was NOT NULL). After migration V4
        // the column is nullable, but we still create a placeholder for
        // backwards compatibility and device auditing.
        if (device == null) {
            device = createPlaceholderDevice(user, ipAddress, userAgent);
        }

        byte[] tokenBytes = new byte[TOKEN_BYTES];
        new SecureRandom().nextBytes(tokenBytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        String tokenHash = hashToken(rawToken);

        Session session = new Session();
        session.setUser(user);
        session.setDevice(device);
        session.setSessionTokenHash(tokenHash);
        session.setIpAddress(ipAddress);
        session.setUserAgent(userAgent);
        session.setExpiresAt(Instant.now().plus(Duration.ofDays(SESSION_DURATION_DAYS)));

        sessionRepository.save(session);
        log.info("Session created for user: {} (device: {})", user.getId(), device.getId());

        return rawToken;
    }

    /**
     * Creates a minimal placeholder device for authentication flows that
     * don't have device context (e.g., legacy login paths). This ensures
     * the device FK constraint is satisfied.
     */
    private Device createPlaceholderDevice(User user, String ipAddress, String userAgent) {
        String deviceUuid = PLACEHOLDER_DEVICE_PREFIX + UUID.randomUUID().toString();

        Device placeholder = new Device();
        placeholder.setUser(user);
        placeholder.setDeviceUuid(deviceUuid);
        placeholder.setDeviceName("Auto-created (login)");
        placeholder.setTrusted(false);
        placeholder.setLastSeen(Instant.now());

        // Parse basic browser info from user-agent if available
        if (userAgent != null) {
            String ua = userAgent.toLowerCase();
            if (ua.contains("chrome")) placeholder.setBrowserName("Chrome");
            else if (ua.contains("firefox")) placeholder.setBrowserName("Firefox");
            else if (ua.contains("safari")) placeholder.setBrowserName("Safari");
            else if (ua.contains("edge")) placeholder.setBrowserName("Edge");
            else placeholder.setBrowserName("Unknown");

            if (ua.contains("windows")) placeholder.setOperatingSystem("Windows");
            else if (ua.contains("mac")) placeholder.setOperatingSystem("macOS");
            else if (ua.contains("linux")) placeholder.setOperatingSystem("Linux");
            else if (ua.contains("android")) placeholder.setOperatingSystem("Android");
            else if (ua.contains("ios")) placeholder.setOperatingSystem("iOS");
            else placeholder.setOperatingSystem("Unknown");
        }

        return deviceRepository.save(placeholder);
    }

    @Transactional
    public Optional<User> validateSession(String rawToken) {
        String tokenHash = hashToken(rawToken);
        var opt = sessionRepository.findBySessionTokenHash(tokenHash);

        if (opt.isEmpty()) {
            log.warn("Session not found");
            return Optional.empty();
        }

        Session session = opt.get();
        Instant now = Instant.now();

        if (now.isAfter(session.getExpiresAt())) {
            log.warn("Session expired");
            sessionRepository.delete(session);
            return Optional.empty();
        }

        if (session.isRevoked()) {
            log.warn("Session revoked");
            return Optional.empty();
        }

        session.setLastActivity(now);
        sessionRepository.save(session);

        User user = session.getUser();
        org.hibernate.Hibernate.initialize(user);

        return Optional.of(user);
    }

    @Transactional
    public void revokeSession(String rawToken) {
        String tokenHash = hashToken(rawToken);
        sessionRepository.findBySessionTokenHash(tokenHash).ifPresent(session -> {
            session.setRevoked(true);
            sessionRepository.save(session);
            log.info("Session revoked");
        });
    }

    @Transactional
    public void revokeByDeviceId(UUID deviceId) {
        sessionRepository.deleteByDeviceId(deviceId);
        log.info("Sessions revoked for device: {}", deviceId);
    }

    @Transactional
    public void revokeAllUserSessions(UUID userId) {
        sessionRepository.deleteByUserId(userId);
        log.info("All sessions revoked for user: {}", userId);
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
