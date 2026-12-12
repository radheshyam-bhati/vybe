package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.PasswordChangeRequest;
import com.pscp.dto.SearchUserDto;
import com.pscp.dto.UpdateProfileRequest;
import com.pscp.dto.UpdateSettingsRequest;
import com.pscp.dto.UserDto;
import com.pscp.entity.User;
import com.pscp.entity.UserSetting;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.UserRepository;
import com.pscp.repository.UserSettingRepository;
import com.pscp.service.UserProfileService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Users", description = "User profile and settings management")
@RestController
@RequestMapping("/api")
public class UserController {

    @Value("${vybe.file.storage:./uploads}")
    private String fileStoragePath;

    private final UserRepository userRepository;
    private final UserSettingRepository userSettingRepository;
    private final FriendshipRepository friendshipRepository;
    private final FriendRequestRepository friendRequestRepository;
    private final UserSessionExtractor sessionExtractor;
    private final UserProfileService userProfileService;

    public UserController(UserRepository userRepository,
                          UserSettingRepository userSettingRepository,
                          FriendshipRepository friendshipRepository,
                          FriendRequestRepository friendRequestRepository,
                          UserSessionExtractor sessionExtractor,
                          UserProfileService userProfileService) {
        this.userRepository = userRepository;
        this.userSettingRepository = userSettingRepository;
        this.friendshipRepository = friendshipRepository;
        this.friendRequestRepository = friendRequestRepository;
        this.sessionExtractor = sessionExtractor;
        this.userProfileService = userProfileService;
    }

    @GetMapping("/users/me")
    public ResponseEntity<?> getMe(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        User u = userOpt.get();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", u.getId());
        data.put("username", u.getUsername());
        data.put("displayName", u.getDisplayName());
        data.put("email", u.getEmail());
        data.put("avatarUrl", u.getAvatarUrl());
        data.put("statusMessage", u.getStatusMessage());
        data.put("bio", u.getBio());
        data.put("provider", u.getProvider() != null ? u.getProvider() : "local");
        data.put("emailVerified", u.isEmailVerified());
        data.put("searchable", u.isSearchable());
        data.put("mfaEnabled", u.isMfaEnabled());
        data.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
        return ResponseEntity.ok(Map.of("success", true, "data", data));
    }

    @PutMapping("/users/me")
    public ResponseEntity<?> updateMe(@Valid @RequestBody UpdateProfileRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        if (body.getDisplayName() != null) {
            String trimmed = body.getDisplayName().trim();
            if (trimmed.length() < 2 || trimmed.length() > 100) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Display name must be between 2 and 100 characters."));
            }
            user.setDisplayName(trimmed);
        }
        if (body.getStatusMessage() != null) {
            String status = body.getStatusMessage().trim();
            if (status.length() > 200) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Status message must be at most 200 characters."));
            }
            user.setStatusMessage(status);
        }
        if (body.getBio() != null) {
            String bio = body.getBio().trim();
            if (bio.length() > 500) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Bio must be at most 500 characters."));
            }
            user.setBio(bio);
        }
        if (body.getAvatarUrl() != null) {
            user.setAvatarUrl(body.getAvatarUrl());
        }
        userRepository.save(user);

        return ResponseEntity.ok(Map.of("success", true, "data", UserDto.fromEntity(user)));
    }

    @PostMapping("/users/me/avatar")
    public ResponseEntity<?> uploadAvatar(@RequestParam("file") MultipartFile file, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        if (file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "File is empty."));
        }
        if (file.getSize() > 5L * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Avatar must be 5 MB or smaller."));
        }
        String contentType = file.getContentType();
        if (contentType == null || !(contentType.equals("image/jpeg") || contentType.equals("image/png")
                || contentType.equals("image/webp") || contentType.equals("image/gif"))) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Only JPEG, PNG, WebP, or GIF images are allowed."));
        }
        try {
            String ext = switch (contentType) {
                case "image/jpeg" -> ".jpg";
                case "image/webp" -> ".webp";
                case "image/gif" -> ".gif";
                default -> ".png";
            };
            String filename = "avatar_" + UUID.randomUUID() + ext;
            Path uploadDir = Paths.get(fileStoragePath, "avatars");
            Files.createDirectories(uploadDir);
            Path target = uploadDir.resolve(filename);
            Files.copy(file.getInputStream(), target);

            User user = userOpt.get();
            String avatarUrl = "/uploads/avatars/" + filename;
            user.setAvatarUrl(avatarUrl);
            userRepository.save(user);

            return ResponseEntity.ok(Map.of("success", true, "data", Map.of("avatarUrl", avatarUrl)));
        } catch (IOException e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to upload avatar."));
        }
    }

    @PutMapping("/users/me/password")
    public ResponseEntity<?> changePassword(@Valid @RequestBody PasswordChangeRequest request,
                                              HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        try {
            userProfileService.changePassword(
                userOpt.get().getId(),
                request.getCurrentPassword(),
                request.getNewPassword(),
                httpRequest.getRemoteAddr(),
                httpRequest.getHeader("User-Agent"));
            return ResponseEntity.ok(Map.of("success", true, "message", "Password changed."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/users/me/settings")
    public ResponseEntity<?> getSettings(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        UserSetting settings = userSettingRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    UserSetting s = new UserSetting();
                    s.setUser(user);
                    return userSettingRepository.save(s);
                });

        return ResponseEntity.ok(Map.of("success", true, "data", settings));
    }

    @PutMapping("/users/me/settings")
    public ResponseEntity<?> updateSettings(@Valid @RequestBody UpdateSettingsRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        UserSetting settings = userSettingRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    UserSetting s = new UserSetting();
                    s.setUser(user);
                    return s;
                });

        if (body.getTheme() != null) {
            if (!java.util.Set.of("dark", "light", "system").contains(body.getTheme())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid theme."));
            }
            settings.setTheme(body.getTheme());
        }
        if (body.getLanguage() != null) {
            if (!java.util.Set.of("en", "hi", "es").contains(body.getLanguage())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Unsupported language."));
            }
            settings.setLanguage(body.getLanguage());
        }
        if (body.getFontSize() != null) {
            if (!java.util.Set.of("small", "medium", "large").contains(body.getFontSize())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid fontSize."));
            }
            settings.setFontSize(body.getFontSize());
        }
        if (body.getChatDensity() != null) {
            if (!java.util.Set.of("compact", "comfortable", "spacious").contains(body.getChatDensity())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid chatDensity."));
            }
            settings.setChatDensity(body.getChatDensity());
        }
        if (body.getNotificationsEnabled() != null) settings.setNotificationsEnabled(body.getNotificationsEnabled());
        if (body.getSoundEnabled() != null) settings.setSoundEnabled(body.getSoundEnabled());
        if (body.getMessagePreview() != null) settings.setMessagePreview(body.getMessagePreview());
        if (body.getCallNotifications() != null) settings.setCallNotifications(body.getCallNotifications());
        if (body.getEmailNotifications() != null) settings.setEmailNotifications(body.getEmailNotifications());
        if (body.getShowOnlineStatus() != null) settings.setShowOnlineStatus(body.getShowOnlineStatus());
        if (body.getShowLastSeen() != null) settings.setShowLastSeen(body.getShowLastSeen());
        if (body.getReadReceipts() != null) settings.setReadReceipts(body.getReadReceipts());
        if (body.getTypingIndicator() != null) settings.setTypingIndicator(body.getTypingIndicator());
        if (body.getProfileVisibility() != null) {
            if (!java.util.Set.of("everyone", "contacts", "nobody").contains(body.getProfileVisibility())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid profileVisibility."));
            }
            settings.setProfileVisibility(body.getProfileVisibility());
            user.setSearchable(!"nobody".equals(body.getProfileVisibility()));
            userRepository.save(user);
        }

        UserSetting saved = userSettingRepository.save(settings);
        if (saved == null) saved = settings;
        return ResponseEntity.ok(Map.of("success", true, "message", "Settings updated.", "data", saved));
    }

    @DeleteMapping("/users/me")
    public ResponseEntity<?> deleteAccount(@RequestBody(required = false) Map<String, String> body,
                                           HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        String confirmation = body != null ? body.get("confirmation") : null;
        try {
            userProfileService.deleteAccount(
                    userOpt.get().getId(),
                    confirmation,
                    httpRequest.getRemoteAddr(),
                    httpRequest.getHeader("User-Agent"));
            org.springframework.http.ResponseCookie cleared = org.springframework.http.ResponseCookie
                    .from("__Host-user_session", "")
                    .httpOnly(true).secure(true).path("/").maxAge(0).sameSite("Strict").build();
            return ResponseEntity.ok()
                    .header(org.springframework.http.HttpHeaders.SET_COOKIE, cleared.toString())
                    .body(Map.of("success", true, "message", "Account deleted."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/users/search")
    public ResponseEntity<?> searchUsers(@RequestParam("q") String query, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String cleanQuery = query == null ? "" : query.trim().replaceFirst("^@+", "");
        if (cleanQuery.length() < 2) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Query must be at least 2 characters."));
        }

        User currentUser = userOpt.get();
        var users = userRepository.searchUsers(cleanQuery);
        var list = users.stream()
                .filter(u -> !u.getId().equals(currentUser.getId()))
                .limit(25)
                .map(u -> toSearchUserDto(currentUser, u))
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @GetMapping("/users/discover")
    public ResponseEntity<?> discoverUsers(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User currentUser = userOpt.get();
        var users = userRepository.findByIsActiveTrueAndIsSearchableTrue();
        var list = users.stream()
                .filter(u -> !u.getId().equals(currentUser.getId()))
                .limit(25)
                .map(u -> toSearchUserDto(currentUser, u))
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    private SearchUserDto toSearchUserDto(User currentUser, User u) {
        SearchUserDto dto = new SearchUserDto();
        dto.setId(u.getId());
        dto.setUsername(u.getUsername());
        dto.setDisplayName(u.getDisplayName());
        dto.setAvatarUrl(u.getAvatarUrl());
        dto.setFriend(friendshipRepository.findByUserIdAndFriendId(currentUser.getId(), u.getId()).isPresent());
        dto.setHasPendingRequest(
                friendRequestRepository.findBySenderIdAndReceiverId(currentUser.getId(), u.getId())
                        .filter(fr -> "PENDING".equals(fr.getStatus()))
                        .isPresent() ||
                friendRequestRepository.findBySenderIdAndReceiverId(u.getId(), currentUser.getId())
                        .filter(fr -> "PENDING".equals(fr.getStatus()))
                        .isPresent()
        );
        return dto;
    }

    /**
     * Public-safe profile lookup by username — powers shareable profile links
     * (/u/{username}). Returns only fields safe to show to any authenticated
     * user; private fields (email, settings) are never exposed here.
     */
    @GetMapping("/users/by-username/{username}")
    public ResponseEntity<?> getPublicProfile(@PathVariable String username, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var user = userRepository.findByUsername(username);
        if (user.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        User u = user.get();
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("id", u.getId().toString());
        profile.put("username", u.getUsername());
        profile.put("displayName", u.getDisplayName());
        profile.put("avatarUrl", u.getAvatarUrl());
        profile.put("statusMessage", u.getStatusMessage());
        return ResponseEntity.ok(Map.of("success", true, "data", profile));
    }
}
