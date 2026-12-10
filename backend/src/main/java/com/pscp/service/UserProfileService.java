package com.pscp.service;

import com.pscp.entity.BlockedUser;
import com.pscp.entity.User;
import com.pscp.repository.BlockedUserRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class UserProfileService {

    private static final Logger log = LoggerFactory.getLogger(UserProfileService.class);

    private final UserRepository userRepository;
    private final BlockedUserRepository blockedUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final SessionService sessionService;
    private final SecurityLogger securityLogger;

    public UserProfileService(UserRepository userRepository,
                              BlockedUserRepository blockedUserRepository,
                              PasswordEncoder passwordEncoder,
                              SessionService sessionService,
                              SecurityLogger securityLogger) {
        this.userRepository = userRepository;
        this.blockedUserRepository = blockedUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.sessionService = sessionService;
        this.securityLogger = securityLogger;
    }

    public User getProfile(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    @Transactional
    public User updateProfile(UUID userId, String displayName, String statusMessage,
                               String avatarUrl) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (displayName != null) user.setDisplayName(displayName.trim());
        if (statusMessage != null) user.setStatusMessage(statusMessage);
        if (avatarUrl != null) user.setAvatarUrl(avatarUrl);

        user = userRepository.save(user);
        log.info("Profile updated for user: {}", userId);
        return user;
    }

    public List<User> searchUsers(String query, UUID currentUserId) {
        String searchTerm = query.toLowerCase().trim();

        List<BlockedUser> blockedByMe = blockedUserRepository.findByBlockerId(currentUserId);
        List<BlockedUser> blockedMe = blockedUserRepository.findByBlockerId(currentUserId);

        List<User> results = userRepository.findByUsernameContainingIgnoreCase(searchTerm);
        List<User> filtered = new ArrayList<>();

        for (User user : results) {
            if (user.getId().equals(currentUserId)) continue;
            if (!user.isSearchable()) continue;

            boolean isBlockedByMe = blockedByMe.stream()
                    .anyMatch(b -> b.getBlocked().getId().equals(user.getId()));
            boolean isBlockingMe = blockedMe.stream()
                    .anyMatch(b -> b.getBlocked().getId().equals(currentUserId));

            if (!isBlockedByMe && !isBlockingMe) {
                filtered.add(user);
            }
        }

        return filtered;
    }

    @Transactional
    public void changePassword(UUID userId, String currentPassword, String newPassword,
                               String ipAddress, String userAgent) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new IllegalArgumentException("Current password is incorrect");
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        sessionService.revokeAllUserSessions(userId);
        securityLogger.log("PASSWORD_CHANGED", user.getEmail(), userId,
            ipAddress, userAgent, "/api/users/me/password");
        log.info("Password changed for user: {}", userId);
    }

    @Transactional
    public void deleteAccount(UUID userId, String passwordOrConfirmation,
                              String ipAddress, String userAgent) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        boolean hasLocalPassword = user.getPasswordHash() != null && !user.getPasswordHash().isBlank();
        if (hasLocalPassword) {
            if (passwordOrConfirmation == null || !passwordEncoder.matches(passwordOrConfirmation, user.getPasswordHash())) {
                throw new IllegalArgumentException("Current password is incorrect");
            }
        } else {
            if (!"DELETE".equals(passwordOrConfirmation)) {
                throw new IllegalArgumentException("Please type DELETE to confirm account deletion");
            }
        }

        user.setActive(false);
        user.setSearchable(false);
        userRepository.save(user);
        sessionService.revokeAllUserSessions(userId);
        securityLogger.log("ACCOUNT_DELETED", user.getEmail(), userId,
                ipAddress, userAgent, "/api/users/me");
        log.info("Account deactivated/deleted for user: {}", userId);
    }
}
