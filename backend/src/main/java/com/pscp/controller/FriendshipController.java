package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.repository.FriendshipRepository;
import com.pscp.service.FriendshipService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@Tag(name = "Friends", description = "List friends, manage friendships, and set nicknames")
@RestController
@RequestMapping("/api/friends")
public class FriendshipController {

    private final FriendshipRepository friendshipRepository;
    private final FriendshipService friendshipService;
    private final UserSessionExtractor sessionExtractor;

    public FriendshipController(FriendshipRepository friendshipRepository,
                                FriendshipService friendshipService,
                                UserSessionExtractor sessionExtractor) {
        this.friendshipRepository = friendshipRepository;
        this.friendshipService = friendshipService;
        this.sessionExtractor = sessionExtractor;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<?> listFriends(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID currentUserId = userOpt.get().getId();
        var friendships = friendshipRepository.findByUserId(currentUserId);
        var list = friendships.stream().map(f -> {
            var friend = f.getFriend();
            Map<String, Object> map = new java.util.LinkedHashMap<>();
            map.put("id", friend.getId().toString());
            map.put("username", friend.getUsername());
            map.put("displayName", f.getNickname() != null ? f.getNickname() : friend.getDisplayName());
            map.put("nickname", f.getNickname());
            map.put("avatarUrl", friend.getAvatarUrl());
            map.put("statusMessage", friend.getStatusMessage());
            map.put("createdAt", f.getCreatedAt().toString());
            return map;
        }).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @PutMapping("/{userId}/nickname")
    public ResponseEntity<?> updateNickname(@PathVariable UUID userId,
                                             @RequestBody Map<String, String> body,
                                             HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String nickname = body.get("nickname");
        if (nickname != null && nickname.trim().length() > 50) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Nickname must be 50 characters or less."));
        }

        try {
            friendshipService.updateNickname(userOpt.get().getId(), userId, nickname);
            return ResponseEntity.ok(Map.of("success", true, "message", "Nickname updated."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<?> removeFriend(@PathVariable UUID userId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID currentUserId = userOpt.get().getId();
        var f1 = friendshipRepository.findByUserIdAndFriendId(currentUserId, userId);
        var f2 = friendshipRepository.findByUserIdAndFriendId(userId, currentUserId);

        if (f1.isEmpty() && f2.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Not friends."));
        }

        f1.ifPresent(friendshipRepository::delete);
        f2.ifPresent(friendshipRepository::delete);

        return ResponseEntity.ok(Map.of("success", true, "message", "Friend removed."));
    }
}