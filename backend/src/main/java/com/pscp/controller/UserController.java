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
        return ResponseEntity.ok(Map.of("success", true, "data", UserDto.fromEntity(userOpt.get())));
    }

    @PutMapping("/users/me")
    public ResponseEntity<?> updateMe(@Valid @RequestBody UpdateProfileRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        if (body.getDisplayName() != null) {
            user.setDisplayName(body.getDisplayName().trim());
        }
        if (body.getStatusMessage() != null) {
            user.setStatusMessage(body.getStatusMessage());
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
        try {
            String ext = file.getOriginalFilename() != null && file.getOriginalFilename().contains(".")
                ? file.getOriginalFilename().substring(file.getOriginalFilename().lastIndexOf('.')) : ".png";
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

        if (body.getTheme() != null) settings.setTheme(body.getTheme());
        if (body.getLanguage() != null) settings.setLanguage(body.getLanguage());
        if (body.getFontSize() != null) settings.setFontSize(body.getFontSize());
        if (body.getChatDensity() != null) settings.setChatDensity(body.getChatDensity());
        if (body.getNotificationsEnabled() != null) settings.setNotificationsEnabled(body.getNotificationsEnabled());
        if (body.getSoundEnabled() != null) settings.setSoundEnabled(body.getSoundEnabled());
        if (body.getMessagePreview() != null) settings.setMessagePreview(body.getMessagePreview());
        if (body.getShowOnlineStatus() != null) settings.setShowOnlineStatus(body.getShowOnlineStatus());
        if (body.getShowLastSeen() != null) settings.setShowLastSeen(body.getShowLastSeen());
        if (body.getReadReceipts() != null) settings.setReadReceipts(body.getReadReceipts());
        if (body.getTypingIndicator() != null) settings.setTypingIndicator(body.getTypingIndicator());

        userSettingRepository.save(settings);
        return ResponseEntity.ok(Map.of("success", true, "message", "Settings updated."));
    }

    @GetMapping("/users/search")
    public ResponseEntity<?> searchUsers(@RequestParam("q") String query, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        if (query == null || query.trim().length() < 2) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Query must be at least 2 characters."));
        }

        User currentUser = userOpt.get();
        var users = userRepository.searchUsers(query.trim());
        var list = users.stream()
                .filter(u -> !u.getId().equals(currentUser.getId()))
                .map(u -> {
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
                })
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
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
