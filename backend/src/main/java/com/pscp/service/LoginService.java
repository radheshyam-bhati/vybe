package com.pscp.service;

import com.pscp.entity.User;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
public class LoginService {

    private static final Logger log = LoggerFactory.getLogger(LoginService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthSecurityService authSecurityService;
    private final AuthEmailService authEmailService;
    private final PasswordMigrationService passwordMigrationService;

    public LoginService(UserRepository userRepository,
                        PasswordEncoder passwordEncoder,
                        AuthSecurityService authSecurityService,
                        AuthEmailService authEmailService,
                        PasswordMigrationService passwordMigrationService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authSecurityService = authSecurityService;
        this.authEmailService = authEmailService;
        this.passwordMigrationService = passwordMigrationService;
    }

    public record LoginResult(boolean success, User user, String errorMessage, boolean mfaRequired, String mfaToken) {
        public LoginResult(boolean success, User user, String errorMessage) {
            this(success, user, errorMessage, false, null);
        }
        public LoginResult(boolean success, User user, String errorMessage, boolean mfaRequired, String mfaToken) {
            this.success = success;
            this.user = user;
            this.errorMessage = errorMessage;
            this.mfaRequired = mfaRequired;
            this.mfaToken = mfaToken;
        }
    }

    @Transactional
    public LoginResult authenticate(String loginValue, String password,
                                     String ipAddress, String userAgent, String endpoint) {
        String sanitizedLogin = loginValue != null ? loginValue.toLowerCase().trim() : "";

        Optional<User> userOpt = userRepository.findByEmail(sanitizedLogin);
        if (userOpt.isEmpty()) {
            userOpt = userRepository.findByUsername(sanitizedLogin);
        }

        if (userOpt.isEmpty()) {
            return new LoginResult(false, null, "Invalid email or password.");
        }

        User user = userOpt.get();
        String userId = user.getId().toString();
        String email = user.getEmail();

        if (authSecurityService.isIpRateLimited(ipAddress, endpoint)) {
            return new LoginResult(false, null, "Too many requests. Please try again later.");
        }

        var lockCheck = authSecurityService.checkAccountLock(userId);
        if (lockCheck.locked()) {
            log.warn("Login rejected — account locked for user {}", userId);
            return new LoginResult(false, null, "Invalid email or password.");
        }

        if (authSecurityService.requiresBackoff(userId)) {
            long remainingMs = authSecurityService.getRequiredBackoffMillis(userId);
            log.debug("Backoff active for user {}: {}ms remaining", userId, remainingMs);
            if (remainingMs > 0) {
                try {
                    Thread.sleep(remainingMs);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            authSecurityService.recordFailedAttempt(userId, email, ipAddress, userAgent, endpoint);
            authSecurityService.applyProgressiveBackoff(userId);

            return new LoginResult(false, null, "Invalid email or password.");
        }

        if (!user.isActive()) {
            return new LoginResult(false, null, "Invalid email or password.");
        }

        authSecurityService.resetOnSuccess(userId);

        String newHash = passwordMigrationService.rehashIfNeeded(
            password, user.getPasswordHash(),
            userId, email, ipAddress, userAgent, endpoint);
        if (newHash != null) {
            user.setPasswordHash(newHash);
        }

        user.setLastLogin(Instant.now());
        userRepository.save(user);

        return new LoginResult(true, user, null);
    }

    public void notifyAccountLocked(String userId, String ipAddress, String userAgent) {
        userRepository.findById(UUID.fromString(userId)).ifPresent(user -> {
            Instant now = Instant.now();
            String browserInfo = userAgent != null ? userAgent : "unknown";
            authEmailService.sendAccountLockedNotification(user.getEmail(), now, ipAddress, browserInfo);
        });
    }
}
