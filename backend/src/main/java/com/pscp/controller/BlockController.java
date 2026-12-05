package com.pscp.controller;

import com.pscp.entity.BlockedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.repository.BlockedUserRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@Tag(name = "User Blocks", description = "Block, unblock, and list blocked users")
@RestController
@RequestMapping("/api/blocks")
public class BlockController {

    private final BlockedUserRepository blockedUserRepository;
    private final UserRepository userRepository;
    private final UserSessionExtractor sessionExtractor;

    public BlockController(BlockedUserRepository blockedUserRepository,
                           UserRepository userRepository,
                           UserSessionExtractor sessionExtractor) {
        this.blockedUserRepository = blockedUserRepository;
        this.userRepository = userRepository;
        this.sessionExtractor = sessionExtractor;
    }

    @PostMapping
    public ResponseEntity<?> blockUser(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String userId = body.get("userId");
        if (userId == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId is required."));
        }

        UUID targetId;
        try {
            targetId = UUID.fromString(userId);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid user ID."));
        }

        var targetOpt = userRepository.findById(targetId);
        if (targetOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        var blocker = userOpt.get();
        if (blocker.getId().equals(targetId)) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Cannot block yourself."));
        }

        if (blockedUserRepository.existsByBlockerIdAndBlockedId(blocker.getId(), targetId)) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "User already blocked."));
        }

        BlockedUser bu = new BlockedUser();
        bu.setBlocker(blocker);
        bu.setBlocked(targetOpt.get());
        blockedUserRepository.save(bu);

        return ResponseEntity.ok(Map.of("success", true, "message", "User blocked."));
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<?> unblockUser(@PathVariable UUID userId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var blocked = blockedUserRepository.findByBlockerId(userOpt.get().getId()).stream()
                .filter(b -> b.getBlocked().getId().equals(userId))
                .findFirst();
        if (blocked.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not blocked."));
        }

        blockedUserRepository.delete(blocked.get());

        return ResponseEntity.ok(Map.of("success", true, "message", "User unblocked."));
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<?> listBlocked(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var blocked = blockedUserRepository.findByBlockerId(userOpt.get().getId());
        var list = blocked.stream().map(b -> {
            var bu = b.getBlocked();
            Map<String, Object> map = new java.util.LinkedHashMap<>();
            map.put("id", bu.getId().toString());
            map.put("username", bu.getUsername());
            map.put("displayName", bu.getDisplayName());
            map.put("createdAt", b.getCreatedAt().toString());
            return map;
        }).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }
}