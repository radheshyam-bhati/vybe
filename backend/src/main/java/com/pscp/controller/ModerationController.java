package com.pscp.controller;

import com.pscp.entity.Mute;
import com.pscp.entity.Warning;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.service.ModerationService;
import com.pscp.service.UserAuditService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Moderation", description = "Group moderation: mutes, warnings, and timed penalties")
@RestController
@RequestMapping("/api/moderation")
public class ModerationController {

    private final ModerationService moderationService;
    private final UserSessionExtractor sessionExtractor;
    private final UserAuditService auditService;
    private final ConversationMemberRepository memberRepository;

    public ModerationController(ModerationService moderationService,
                                 UserSessionExtractor sessionExtractor,
                                 UserAuditService auditService,
                                 ConversationMemberRepository memberRepository) {
        this.moderationService = moderationService;
        this.sessionExtractor = sessionExtractor;
        this.auditService = auditService;
        this.memberRepository = memberRepository;
    }

    private boolean isGroupModerator(UUID userId, UUID groupId) {
        return memberRepository.findByConversationIdAndUserId(groupId, userId)
                .map(m -> "ADMIN".equals(m.getRole()) || "MODERATOR".equals(m.getRole()))
                .orElse(false);
    }

    private ResponseEntity<?> requireModerator(UUID userId, UUID groupId) {
        if (!isGroupModerator(userId, groupId)) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only group moderators can perform this action."));
        }
        return null;
    }

    @PostMapping("/mute")
    public ResponseEntity<?> muteUser(@RequestBody Map<String, Object> body,
                                       HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID userId = parseUUID(body.get("userId"));
        UUID groupId = parseUUID(body.get("groupId"));
        String reason = (String) body.get("reason");
        long durationMinutes = body.containsKey("durationMinutes") ? ((Number) body.get("durationMinutes")).longValue() : 60;

        if (userId == null || groupId == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId and groupId are required."));
        }

        var denied = requireModerator(userOpt.get().getId(), groupId);
        if (denied != null) return denied;

        try {
            Mute mute = moderationService.muteUser(userOpt.get().getId(), userId, groupId, reason, Duration.ofMinutes(durationMinutes));
            auditService.log(userOpt.get().getId(), "MUTE_USER", userId, "User",
                    "{\"groupId\":\"" + groupId + "\",\"duration\":" + durationMinutes + ",\"reason\":\"" + (reason != null ? reason : "") + "\"}");
            return ResponseEntity.ok(Map.of("success", true, "data", muteToMap(mute)));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/unmute")
    public ResponseEntity<?> unmuteUser(@RequestBody Map<String, Object> body,
                                         HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID userId = parseUUID(body.get("userId"));
        UUID groupId = parseUUID(body.get("groupId"));

        if (userId == null || groupId == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId and groupId are required."));
        }

        var denied = requireModerator(userOpt.get().getId(), groupId);
        if (denied != null) return denied;

        moderationService.unmuteUser(userOpt.get().getId(), userId, groupId);
        auditService.log(userOpt.get().getId(), "UNMUTE_USER", userId, "User",
                "{\"groupId\":\"" + groupId + "\"}");
        return ResponseEntity.ok(Map.of("success", true, "message", "User unmuted."));
    }

    @PostMapping("/warn")
    public ResponseEntity<?> warnUser(@RequestBody Map<String, Object> body,
                                       HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID userId = parseUUID(body.get("userId"));
        UUID groupId = body.containsKey("groupId") ? parseUUID(body.get("groupId")) : null;
        String reason = (String) body.get("reason");

        if (userId == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId is required."));
        }

        if (groupId != null) {
            var denied = requireModerator(userOpt.get().getId(), groupId);
            if (denied != null) return denied;
        }

        try {
            Warning warning = moderationService.warnUser(userOpt.get().getId(), userId, groupId, reason);
            auditService.log(userOpt.get().getId(), "WARN_USER", userId, "User",
                    "{\"groupId\":\"" + (groupId != null ? groupId : "") + "\",\"reason\":\"" + (reason != null ? reason : "") + "\"}");
            return ResponseEntity.ok(Map.of("success", true, "data", warningToMap(warning)));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/mutes/{groupId}")
    public ResponseEntity<?> getMutes(@PathVariable UUID groupId,
                                       HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var denied = requireModerator(userOpt.get().getId(), groupId);
        if (denied != null) return denied;

        List<Mute> mutes = moderationService.getMutes(groupId);
        var list = mutes.stream().map(this::muteToMap).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @GetMapping("/warnings/{groupId}/{userId}")
    public ResponseEntity<?> getWarnings(@PathVariable UUID groupId,
                                          @PathVariable UUID userId,
                                          HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var denied = requireModerator(userOpt.get().getId(), groupId);
        if (denied != null) return denied;

        List<Warning> warnings = moderationService.getWarnings(userId, groupId);
        var list = warnings.stream().map(this::warningToMap).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    private Map<String, Object> muteToMap(Mute mute) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", mute.getId().toString());
        map.put("userId", mute.getUser().getId().toString());
        map.put("userName", mute.getUser().getDisplayName());
        map.put("groupId", mute.getGroup().getId().toString());
        map.put("moderatorId", mute.getModerator().getId().toString());
        map.put("reason", mute.getReason());
        map.put("expiresAt", mute.getExpiresAt().toString());
        map.put("createdAt", mute.getCreatedAt().toString());
        return map;
    }

    private Map<String, Object> warningToMap(Warning warning) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", warning.getId().toString());
        map.put("userId", warning.getUser().getId().toString());
        map.put("userName", warning.getUser().getDisplayName());
        map.put("moderatorId", warning.getModerator().getId().toString());
        map.put("reason", warning.getReason());
        if (warning.getGroup() != null) {
            map.put("groupId", warning.getGroup().getId().toString());
        }
        map.put("createdAt", warning.getCreatedAt().toString());
        return map;
    }

    private UUID parseUUID(Object value) {
        if (value instanceof String s) {
            try { return UUID.fromString(s); } catch (IllegalArgumentException e) { return null; }
        }
        return null;
    }
}
