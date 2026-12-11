package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.ConversationCreateRequest;
import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

@Tag(name = "Conversations", description = "Create and manage DM and group conversations")
@RestController
@RequestMapping("/api/conversations")
public class ConversationController {

    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final String HMAC_ALGO = "HmacSHA256";
    private static final byte[] HMAC_KEY;

    static {
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        HMAC_KEY = key;
    }

    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;
    private final UserRepository userRepository;
    private final UserSessionExtractor sessionExtractor;

    public ConversationController(ConversationRepository conversationRepository,
                                  ConversationMemberRepository memberRepository,
                                  UserRepository userRepository,
                                  UserSessionExtractor sessionExtractor) {
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.sessionExtractor = sessionExtractor;
    }

    @PostMapping
    public ResponseEntity<?> createConversation(@Valid @RequestBody ConversationCreateRequest body,
                                                 HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User currentUser = userOpt.get();

        if (body.isGroup()) {
            if (body.getName() == null || body.getName().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Group name is required."));
            }
            if (body.getMemberIds() == null || body.getMemberIds().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "At least one member is required."));
            }

            Conversation group = new Conversation();
            group.setName(body.getName());
            group.setGroup(true);
            group.setCreatedBy(currentUser);
            group = conversationRepository.save(group);

            var allMemberIds = new ArrayList<>(body.getMemberIds());
            allMemberIds.add(currentUser.getId());

            for (UUID mid : allMemberIds) {
                var mOpt = userRepository.findById(mid);
                if (mOpt.isPresent()) {
                    ConversationMember cm = new ConversationMember();
                    cm.setConversation(group);
                    cm.setUser(mOpt.get());
                    cm.setRole(mid.equals(currentUser.getId()) ? "ADMIN" : "MEMBER");
                    memberRepository.save(cm);
                }
            }

            return ResponseEntity.ok(Map.of("success", true, "data", conversationToMap(group, currentUser.getId())));
        } else {
            if (body.getUserId() == null) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId is required for DM."));
            }

            var targetOpt = userRepository.findById(body.getUserId());
            if (targetOpt.isEmpty()) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
            }

            var existingMemberships = memberRepository.findByUserId(currentUser.getId());
            for (var myMember : existingMemberships) {
                var otherMembers = memberRepository.findByConversationId(myMember.getConversation().getId());
                boolean hasTarget = otherMembers.stream().anyMatch(m -> m.getUser().getId().equals(body.getUserId()));
                if (hasTarget && !myMember.getConversation().isGroup()) {
                    return ResponseEntity.ok(Map.of("success", true, "data", conversationToMap(myMember.getConversation(), currentUser.getId())));
                }
            }

            Conversation conv = new Conversation();
            conv.setDm(true);
            conv.setCreatedBy(currentUser);
            conv = conversationRepository.save(conv);

            ConversationMember m1 = new ConversationMember();
            m1.setConversation(conv);
            m1.setUser(currentUser);
            m1.setRole("ADMIN");
            memberRepository.save(m1);

            ConversationMember m2 = new ConversationMember();
            m2.setConversation(conv);
            m2.setUser(targetOpt.get());
            memberRepository.save(m2);

            return ResponseEntity.ok(Map.of("success", true, "data", conversationToMap(conv, currentUser.getId())));
        }
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<?> listConversations(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID currentUserId = userOpt.get().getId();
        var memberships = memberRepository.findByUserId(currentUserId);
        var list = memberships.stream()
                .map(m -> conversationToMap(m.getConversation(), currentUserId))
                .sorted((a, b) -> {
                    boolean aPinned = (Boolean) a.getOrDefault("pinned", false);
                    boolean bPinned = (Boolean) b.getOrDefault("pinned", false);
                    if (aPinned != bPinned) return aPinned ? -1 : 1;
                    String aTime = (String) a.getOrDefault("updatedAt", "");
                    String bTime = (String) b.getOrDefault("updatedAt", "");
                    return bTime.compareTo(aTime);
                })
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getConversation(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = conversationRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        return ResponseEntity.ok(Map.of("success", true, "data", conversationToMap(opt.get(), userOpt.get().getId())));
    }

    @PutMapping("/{id}/pin")
    public ResponseEntity<?> togglePin(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        var member = membership.get();
        member.setPinned(!member.isPinned());
        memberRepository.save(member);

        return ResponseEntity.ok(Map.of("success", true, "pinned", member.isPinned()));
    }

    @PutMapping("/{id}/archive")
    public ResponseEntity<?> toggleArchive(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        var member = membership.get();
        member.setArchived(!member.isArchived());
        memberRepository.save(member);

        return ResponseEntity.ok(Map.of("success", true, "archived", member.isArchived()));
    }

    @PostMapping("/{id}/members")
    public ResponseEntity<?> addMember(@PathVariable UUID id,
                                        @RequestBody Map<String, String> body,
                                        HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var convOpt = conversationRepository.findById(id);
        if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty() || !"ADMIN".equals(membership.get().getRole())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only admins can add members."));
        }

        String targetUserId = body.get("userId");
        if (targetUserId == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId is required."));
        }

        UUID targetId;
        try { targetId = UUID.fromString(targetUserId); } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid user ID."));
        }

        var targetOpt = userRepository.findById(targetId);
        if (targetOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        if (memberRepository.findByConversationIdAndUserId(id, targetId).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "User is already a member."));
        }

        ConversationMember cm = new ConversationMember();
        cm.setConversation(convOpt.get());
        cm.setUser(targetOpt.get());
        cm.setRole("MEMBER");
        memberRepository.save(cm);

        return ResponseEntity.ok(Map.of("success", true, "message", "Member added."));
    }

    @DeleteMapping("/{id}/members/{userId}")
    public ResponseEntity<?> removeMember(@PathVariable UUID id,
                                           @PathVariable UUID userId,
                                           HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var convOpt = conversationRepository.findById(id);
        if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
        }

        boolean isSelf = userId.equals(userOpt.get().getId());
        if (!isSelf) {
            var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
            if (membership.isEmpty() || !"ADMIN".equals(membership.get().getRole())) {
                return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only admins can remove members."));
            }
        }

        var targetMembership = memberRepository.findByConversationIdAndUserId(id, userId);
        if (targetMembership.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Member not found."));
        }

        memberRepository.delete(targetMembership.get());
        return ResponseEntity.ok(Map.of("success", true, "message", isSelf ? "Left the group." : "Member removed."));
    }

    @PutMapping("/{id}/disappear-timer")
    public ResponseEntity<?> setDisappearTimer(@PathVariable UUID id,
                                                @RequestBody Map<String, Integer> body,
                                                HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        var opt = conversationRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        Integer timer = body.get("timer");
        if (timer == null || timer < 0) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid timer value."));
        }

        Conversation conv = opt.get();
        conv.setDisappearTimer(timer);
        conversationRepository.save(conv);

        return ResponseEntity.ok(Map.of("success", true, "disappearTimer", timer));
    }

    @PostMapping("/{id}/invite")
    public ResponseEntity<?> generateInvite(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        var convOpt = conversationRepository.findById(id);
        if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
        }
        var membership = memberRepository.findByConversationIdAndUserId(id, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }
        try {
            Mac mac = Mac.getInstance(HMAC_ALGO);
            mac.init(new SecretKeySpec(HMAC_KEY, HMAC_ALGO));
            String payload = id + "." + Instant.now().getEpochSecond();
            byte[] sig = mac.doFinal(payload.getBytes());
            String token = B64.encodeToString((payload + "." + B64.encodeToString(sig)).getBytes());
            return ResponseEntity.ok(Map.of("success", true, "data", Map.of("token", token, "url", "/join?code=" + token)));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to generate invite."));
        }
    }

    @PostMapping("/join/{token}")
    public ResponseEntity<?> joinByInvite(@PathVariable String token, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        try {
            String decoded = new String(Base64.getUrlDecoder().decode(token));
            String[] parts = decoded.split("\\.");
            if (parts.length < 3) {
                return ResponseEntity.status(400).body(Map.of("success", false, "message", "Invalid invite code."));
            }
            UUID convId = UUID.fromString(parts[0]);
            Mac mac = Mac.getInstance(HMAC_ALGO);
            mac.init(new SecretKeySpec(HMAC_KEY, HMAC_ALGO));
            String payload = parts[0] + "." + parts[1];
            byte[] expected = mac.doFinal(payload.getBytes());
            if (!MessageDigest.isEqual(expected, Base64.getUrlDecoder().decode(parts[2]))) {
                return ResponseEntity.status(400).body(Map.of("success", false, "message", "Invalid invite code."));
            }
            var convOpt = conversationRepository.findById(convId);
            if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
            }
            var existing = memberRepository.findByConversationIdAndUserId(convId, userOpt.get().getId());
            if (existing.isPresent()) {
                return ResponseEntity.ok(Map.of("success", true, "message", "Already a member.", "data", Map.of("conversationId", convId)));
            }
            ConversationMember member = new ConversationMember();
            member.setConversation(convOpt.get());
            member.setUser(userOpt.get());
            member.setRole("MEMBER");
            memberRepository.save(member);
            return ResponseEntity.ok(Map.of("success", true, "message", "Joined group.", "data", Map.of("conversationId", convId)));
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("success", false, "message", "Invalid invite code."));
        }
    }

    private Map<String, Object> conversationToMap(Conversation conv, UUID currentUserId) {
        var members = memberRepository.findByConversationId(conv.getId());
        var myMembership = members.stream()
                .filter(m -> m.getUser().getId().equals(currentUserId))
                .findFirst().orElse(null);

        String otherUserName = members.stream()
                .filter(m -> !m.getUser().getId().equals(currentUserId))
                .findFirst()
                .map(m -> m.getUser().getDisplayName())
                .orElse("Unknown");

        var memberList = members.stream().map(m -> {
            Map<String, Object> mm = new LinkedHashMap<>();
            mm.put("id", m.getUser().getId().toString());
            mm.put("displayName", m.getUser().getDisplayName());
            mm.put("role", m.getRole());
            mm.put("roleId", m.getRoleId() != null ? m.getRoleId().toString() : null);
            mm.put("username", m.getUser().getUsername());
            mm.put("joinedAt", m.getJoinedAt().toString());
            return mm;
        }).toList();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", conv.getId().toString());
        result.put("name", conv.getName() != null ? conv.getName() : otherUserName);
        result.put("isGroup", conv.isGroup());
        result.put("isDm", conv.isDm());
        result.put("otherUserName", otherUserName);
        result.put("memberCount", members.size());
        result.put("members", memberList);
        result.put("pinned", myMembership != null && myMembership.isPinned());
        result.put("archived", myMembership != null && myMembership.isArchived());
        result.put("disappearTimer", conv.getDisappearTimer());
        result.put("meetingId", conv.getMeetingId() != null ? conv.getMeetingId().toString() : null);
        result.put("createdAt", conv.getCreatedAt() != null ? conv.getCreatedAt().toString() : null);
        result.put("updatedAt", conv.getUpdatedAt() != null ? conv.getUpdatedAt().toString() : null);
        return result;
    }
}