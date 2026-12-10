package com.pscp.service;

import com.pscp.entity.Admin;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
public class AdminAuthService {

    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final AdminSessionService sessionService;
    private final PasswordEncoder passwordEncoder;
    private final AuthSecurityService authSecurityService;
    private final SecurityLogger securityLogger;
    private final PasswordMigrationService passwordMigrationService;

    public AdminAuthService(AdminRepository adminRepository,
                            UserRepository userRepository,
                            AdminSessionService sessionService,
                            PasswordEncoder passwordEncoder,
                            AuthSecurityService authSecurityService,
                            SecurityLogger securityLogger,
                            PasswordMigrationService passwordMigrationService) {
        this.adminRepository = adminRepository;
        this.userRepository = userRepository;
        this.sessionService = sessionService;
        this.passwordEncoder = passwordEncoder;
        this.authSecurityService = authSecurityService;
        this.securityLogger = securityLogger;
        this.passwordMigrationService = passwordMigrationService;
    }

    @Transactional
    public Optional<String> login(String emailOrUsername, String password,
                                   String ipAddress, String userAgent) {
        String value = emailOrUsername.toLowerCase().trim();

        if (authSecurityService.isIpRateLimited(ipAddress, "/api/admin/login")) {
            return Optional.empty();
        }

        Optional<User> userOpt = value.contains("@")
                ? userRepository.findByEmail(value)
                : userRepository.findByUsername(value);

        if (userOpt.isEmpty()) {
            return Optional.empty();
        }

        User user = userOpt.get();
        String userId = user.getId().toString();

        var lockCheck = authSecurityService.checkAccountLock(userId);
        if (lockCheck.locked()) {
            return Optional.empty();
        }

        if (authSecurityService.requiresBackoff(userId)) {
            long remainingMs = authSecurityService.getRequiredBackoffMillis(userId);
            if (remainingMs > 0) {
                try {
                    Thread.sleep(remainingMs);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }

        Optional<Admin> adminOpt = adminRepository.findByUserId(user.getId());
        if (adminOpt.isEmpty() || !adminOpt.get().isActive()) {
            authSecurityService.recordFailedAttempt(userId, user.getEmail(), ipAddress, userAgent, "/api/admin/login");
            authSecurityService.applyProgressiveBackoff(userId);
            return Optional.empty();
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            authSecurityService.recordFailedAttempt(userId, user.getEmail(), ipAddress, userAgent, "/api/admin/login");
            authSecurityService.applyProgressiveBackoff(userId);
            return Optional.empty();
        }

        authSecurityService.resetOnSuccess(userId);

        String newHash = passwordMigrationService.rehashIfNeeded(
            password, user.getPasswordHash(),
            userId, user.getEmail(), ipAddress, userAgent, "/api/admin/login");
        if (newHash != null) {
            user.setPasswordHash(newHash);
        }

        user.setLastLogin(Instant.now());
        userRepository.save(user);

        Admin admin = adminOpt.get();
        String token = sessionService.createSession(admin, ipAddress, userAgent);

        securityLogger.log("LOGIN_SUCCESS", user.getEmail(), user.getId(),
            ipAddress, userAgent, "/api/admin/login");

        return Optional.of(token);
    }

    public void logout(String rawToken) {
        sessionService.revokeSession(rawToken);
    }

    @SuppressWarnings("null")
    public boolean isAdmin(UUID userId) {
        return adminRepository.findByUserId(userId)
                .filter(Admin::isActive)
                .isPresent();
    }
}
