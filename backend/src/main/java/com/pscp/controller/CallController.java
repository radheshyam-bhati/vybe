package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.CallInviteRequest;
import com.pscp.entity.CallSession;
import com.pscp.entity.User;
import com.pscp.repository.CallSessionRepository;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import com.pscp.service.GeoRoutingService;
import com.pscp.service.MediaTokenService;
import com.pscp.service.UserSessionExtractor;
import com.pscp.websocket.ChatWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Calls", description = "Voice and video call session management")
@RestController
@RequestMapping("/api/calls")
public class CallController {

    private final CallSessionRepository callSessionRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;
    private final UserSessionExtractor sessionExtractor;
    private final MediaTokenService mediaTokenService;
    private final GeoRoutingService geoRoutingService;
    private final ChatWebSocketHandler chatWebSocketHandler;

    public CallController(CallSessionRepository callSessionRepository,
                          ConversationRepository conversationRepository,
                          ConversationMemberRepository memberRepository,
                          UserSessionExtractor sessionExtractor,
                          MediaTokenService mediaTokenService,
                          GeoRoutingService geoRoutingService,
                          ChatWebSocketHandler chatWebSocketHandler) {
        this.callSessionRepository = callSessionRepository;
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.sessionExtractor = sessionExtractor;
        this.mediaTokenService = mediaTokenService;
        this.geoRoutingService = geoRoutingService;
        this.chatWebSocketHandler = chatWebSocketHandler;
    }

    @PostMapping("/invite")
    public ResponseEntity<?> inviteCall(@Valid @RequestBody CallInviteRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var convOpt = conversationRepository.findById(body.getConversationId());
        if (convOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(body.getConversationId(), userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        CallSession call = new CallSession();
        call.setConversation(convOpt.get());
        call.setCaller(userOpt.get());
        call.setCallType(body.getCallType() != null ? body.getCallType() : "audio");
        call = callSessionRepository.save(call);

        // Ring the other members of the conversation via their chat socket.
        User caller = userOpt.get();
        boolean peerOnline = chatWebSocketHandler.isAnyOtherMemberOnline(body.getConversationId(), caller.getId());
        chatWebSocketHandler.sendToConversation(
                body.getConversationId(),
                caller.getId(),
                Map.of(
                        "type", "call.incoming",
                        "callId", call.getId().toString(),
                        "conversationId", body.getConversationId().toString(),
                        "fromUserId", caller.getId().toString(),
                        "fromName", caller.getDisplayName(),
                        "withVideo", "video".equals(call.getCallType()),
                        "callType", call.getCallType()
                ));

        Map<String, Object> dto = callToDto(call, caller.getId());
        dto.put("peerOnline", peerOnline);
        return ResponseEntity.ok(Map.of("success", true, "data", dto));
    }

    @PostMapping("/{id}/end")
    public ResponseEntity<?> endCall(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = callSessionRepository.findWithDetailsById(id)
                .or(() -> callSessionRepository.findById(id));
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Call not found."));
        }

        CallSession call = opt.get();
        call.setEndedAt(Instant.now());
        if (call.getDurationSeconds() == null) {
            call.setDurationSeconds((int) Duration.between(call.getStartedAt(), call.getEndedAt()).getSeconds());
        }
        callSessionRepository.save(call);

        // Notify all members (including the caller) that the call ended.
        chatWebSocketHandler.sendToConversation(
                call.getConversation().getId(),
                null,
                Map.of(
                        "type", "call.ended",
                        "callId", call.getId().toString(),
                        "conversationId", call.getConversation().getId().toString()
                ));

        return ResponseEntity.ok(Map.of("success", true, "data", callToDto(call, userOpt.get().getId())));
    }

    @PostMapping("/{id}/join")
    public ResponseEntity<?> joinCall(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = callSessionRepository.findWithDetailsById(id)
                .or(() -> callSessionRepository.findById(id));
        if (opt.isEmpty() || opt.get().getEndedAt() != null) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Call not found or has ended."));
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Joined call."));
    }

    @PostMapping("/{id}/leave")
    public ResponseEntity<?> leaveCall(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Left call."));
    }

    @PostMapping("/{id}/token")
    public ResponseEntity<?> getCallToken(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = callSessionRepository.findWithDetailsById(id)
                .or(() -> callSessionRepository.findById(id));
        if (opt.isEmpty() || opt.get().getEndedAt() != null) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Call not found or has ended."));
        }

        CallSession call = opt.get();
        boolean isMember = memberRepository
                .findByConversationIdAndUserId(call.getConversation().getId(), userOpt.get().getId())
                .isPresent();
        if (!isMember) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        if (!mediaTokenService.isConfigured()) {
            return ResponseEntity.status(503).body(Map.of(
                    "success", false, "message", "Real-time media is not configured on this server."));
        }

        // Select optimal media node using proxy geolocation header or request locale
        String userCountry = resolveCountry(request);
        String peerCountry = userCountry;
        var optimalNode = geoRoutingService.selectOptimalNode(userCountry, peerCountry);

        boolean video = "video".equals(call.getCallType());
        User user = userOpt.get();
        String token = mediaTokenService.mintToken(
                "call-" + call.getId(),
                user.getId().toString(),
                user.getDisplayName(),
                3600,
                true,
                video,
                true);
        if (token == null) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to mint media token."));
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of(
                        "url", optimalNode != null ? optimalNode.wssUrl() : mediaTokenService.getUrl(),
                        "token", token,
                        "room", "call-" + call.getId(),
                        "region", optimalNode != null ? optimalNode.region() : "default"
                )));
    }

    @GetMapping("/history")
    public ResponseEntity<?> getCallHistory(@RequestParam(required = false) UUID conversationId,
                                             HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        UUID userId = userOpt.get().getId();
        List<CallSession> calls;
        if (conversationId != null) {
            if (!memberRepository.existsByConversationIdAndUserId(conversationId, userId)) {
                return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
            }
            calls = callSessionRepository.findByConversationId(conversationId);
        } else {
            calls = callSessionRepository.findByUserConversations(userId);
        }
        calls = new java.util.ArrayList<>(calls);
        calls.sort((a, b) -> {
            Instant sa = a.getStartedAt();
            Instant sb = b.getStartedAt();
            if (sa == null && sb == null) return 0;
            if (sa == null) return 1;
            if (sb == null) return -1;
            return sb.compareTo(sa);
        });

        var list = calls.stream().map(c -> callToDto(c, userId)).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    private Map<String, Object> callToDto(CallSession call, UUID viewerId) {
        boolean isOutgoing = call.getCaller() != null && call.getCaller().getId().equals(viewerId);
        boolean isMissed = !isOutgoing
                && call.getEndedAt() != null
                && (call.getDurationSeconds() == null || call.getDurationSeconds() == 0);
        Map<String, Object> dto = new java.util.LinkedHashMap<>();
        dto.put("id", call.getId().toString());
        dto.put("conversationId", call.getConversation() != null ? call.getConversation().getId().toString() : null);
        dto.put("callerId", call.getCaller() != null ? call.getCaller().getId().toString() : null);
        dto.put("callerName", call.getCaller() != null ? call.getCaller().getDisplayName() : null);
        dto.put("callType", call.getCallType());
        dto.put("direction", isOutgoing ? "outgoing" : "incoming");
        dto.put("missed", isMissed);
        dto.put("startedAt", call.getStartedAt() != null ? call.getStartedAt().toString() : null);
        dto.put("endedAt", call.getEndedAt() != null ? call.getEndedAt().toString() : null);
        dto.put("durationSeconds", call.getDurationSeconds());
        return dto;
    }

    private String resolveCountry(HttpServletRequest request) {
        if (request == null) return "US";
        String cf = request.getHeader("CF-IPCountry");
        if (cf != null && cf.length() == 2 && !"XX".equalsIgnoreCase(cf)) return cf.toUpperCase();
        String xCountry = request.getHeader("X-Country-Code");
        if (xCountry != null && xCountry.length() == 2) return xCountry.toUpperCase();
        String localeCountry = request.getLocale() != null ? request.getLocale().getCountry() : "";
        return localeCountry.length() == 2 ? localeCountry.toUpperCase() : "US";
    }
}