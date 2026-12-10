package com.pscp.service;

import com.pscp.entity.EmailVerificationToken;
import com.pscp.entity.PasswordResetToken;
import com.pscp.entity.User;
import com.pscp.repository.EmailVerificationTokenRepository;
import com.pscp.repository.PasswordResetTokenRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

@Service
public class UserAuthService {

    private static final Logger log = LoggerFactory.getLogger(UserAuthService.class);
    private final UserRepository userRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final SessionService sessionService;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;

    public UserAuthService(UserRepository userRepository,
                           EmailVerificationTokenRepository emailVerificationTokenRepository,
                           PasswordResetTokenRepository passwordResetTokenRepository,
                           SessionService sessionService,
                           PasswordEncoder passwordEncoder,
                           TokenService tokenService) {
        this.userRepository = userRepository;
        this.emailVerificationTokenRepository = emailVerificationTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.sessionService = sessionService;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
    }

    @Transactional
    public User signup(String email, String username, String password, String displayName) {
        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("Email already in use");
        }
        if (userRepository.existsByUsername(username)) {
            throw new IllegalArgumentException("Username already taken");
        }

        User user = new User();
        user.setEmail(email.toLowerCase().trim());
        user.setUsername(username.toLowerCase().trim());
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setDisplayName(displayName.trim());
        user = userRepository.save(user);

        String rawToken = tokenService.generateToken();
        EmailVerificationToken evt = new EmailVerificationToken();
        evt.setUser(user);
        evt.setToken(tokenService.hashToken(rawToken));
        evt.setExpiresAt(Instant.now().plus(Duration.ofHours(24)));
        emailVerificationTokenRepository.save(evt);

        log.info("User registered: {} ({})", user.getUsername(), user.getEmail());
        return user;
    }

    @Transactional
    public User verifyEmail(String rawToken) {
        String tokenHash = tokenService.hashToken(rawToken);
        EmailVerificationToken evt = emailVerificationTokenRepository.findByToken(tokenHash)
                .orElseThrow(() -> new IllegalArgumentException("Invalid verification token"));

        if (evt.isUsed()) {
            throw new IllegalArgumentException("Verification token already used");
        }
        if (Instant.now().isAfter(evt.getExpiresAt())) {
            throw new IllegalArgumentException("Verification token expired");
        }

        evt.setUsed(true);
        emailVerificationTokenRepository.save(evt);

        User user = evt.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);

        log.info("Email verified for user: {}", user.getUsername());
        return user;
    }

    @Transactional
    public String login(String loginStr, String password, String ipAddress, String userAgent) {
        String value = loginStr.toLowerCase().trim();
        Optional<User> userOpt = value.contains("@")
                ? userRepository.findByEmail(value)
                : userRepository.findByUsername(value);

        User user = userOpt.orElseThrow(() -> new IllegalArgumentException("Invalid credentials"));

        if (!user.isEmailVerified()) {
            throw new IllegalArgumentException("Email not verified");
        }
        if (!user.isActive()) {
            throw new IllegalArgumentException("Account is not active");
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new IllegalArgumentException("Invalid credentials");
        }

        user.setLastLogin(Instant.now());
        userRepository.save(user);

        String rawToken = sessionService.createSession(user, null, ipAddress, userAgent);
        log.info("User logged in: {}", user.getUsername());

        return rawToken;
    }

    @Transactional
    public String loginAndMigratePassword(String loginStr, String password, String ipAddress, String userAgent,
                                           PasswordMigrationService passwordMigrationService,
                                           SecurityLogger securityLogger) {
        String value = loginStr.toLowerCase().trim();
        Optional<User> userOpt = value.contains("@")
                ? userRepository.findByEmail(value)
                : userRepository.findByUsername(value);

        User user = userOpt.orElseThrow(() -> new IllegalArgumentException("Invalid credentials"));

        if (!user.isEmailVerified()) {
            throw new IllegalArgumentException("Email not verified");
        }
        if (!user.isActive()) {
            throw new IllegalArgumentException("Account is not active");
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new IllegalArgumentException("Invalid credentials");
        }

        String newHash = passwordMigrationService.rehashIfNeeded(
            password, user.getPasswordHash(),
            user.getId().toString(), user.getEmail(),
            ipAddress, userAgent, "/api/auth/login");
        if (newHash != null) {
            user.setPasswordHash(newHash);
        }

        user.setLastLogin(Instant.now());
        userRepository.save(user);

        String rawToken = sessionService.createSession(user, null, ipAddress, userAgent);
        log.info("User logged in: {}", user.getUsername());

        return rawToken;
    }

    @Transactional
    public void requestPasswordReset(String email) {
        User user = userRepository.findByEmail(email.toLowerCase().trim())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        passwordResetTokenRepository.deleteByUserId(user.getId());

        String rawToken = tokenService.generateToken();
        PasswordResetToken prt = new PasswordResetToken();
        prt.setUser(user);
        prt.setToken(tokenService.hashToken(rawToken));
        prt.setExpiresAt(Instant.now().plus(Duration.ofHours(1)));
        passwordResetTokenRepository.save(prt);

        log.info("Password reset requested for: {}", email);
    }

    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        String tokenHash = tokenService.hashToken(rawToken);
        PasswordResetToken prt = passwordResetTokenRepository.findByToken(tokenHash)
                .orElseThrow(() -> new IllegalArgumentException("Invalid reset token"));

        if (prt.isUsed()) {
            throw new IllegalArgumentException("Reset token already used");
        }
        if (Instant.now().isAfter(prt.getExpiresAt())) {
            throw new IllegalArgumentException("Reset token expired");
        }

        prt.setUsed(true);
        passwordResetTokenRepository.save(prt);

        User user = prt.getUser();
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        log.info("Password reset for user: {}", user.getUsername());
    }
}
