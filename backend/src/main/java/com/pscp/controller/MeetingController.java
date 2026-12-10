package com.pscp.controller;

import com.pscp.dto.CreateMeetingRequest;
import com.pscp.dto.MeetingDto;
import com.pscp.entity.Meeting;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.MeetingRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AuthEmailService;
import com.pscp.service.MediaTokenService;
import com.pscp.service.NotificationService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/meetings")
public class MeetingController {

    private final MeetingRepository meetingRepository;
    private final ConversationMemberRepository memberRepository;
    private final UserSessionExtractor sessionExtractor;
    private final MediaTokenService mediaTokenService;
    private final AuthEmailService authEmailService;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    public MeetingController(MeetingRepository meetingRepository,
                             ConversationMemberRepository memberRepository,
                             UserSessionExtractor sessionExtractor,
                             MediaTokenService mediaTokenService,
                             AuthEmailService authEmailService,
                             ObjectProvider<UserRepository> userRepositoryProvider,
                             ObjectProvider<NotificationService> notificationServiceProvider) {
        this.meetingRepository = meetingRepository;
        this.memberRepository = memberRepository;
        this.sessionExtractor = sessionExtractor;
        this.mediaTokenService = mediaTokenService;
        this.authEmailService = authEmailService;
        this.userRepository = userRepositoryProvider.getIfAvailable();
        this.notificationService = notificationServiceProvider.getIfAvailable();
    }

    /**
     * Mint a media access token for a meeting room. The room name is supplied
     * by the client (scoped as {@code meeting-<uuid>}); only authenticated
     * users may obtain a token.
     */
    @PostMapping("/room-token")
    public ResponseEntity<?> roomToken(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String room = body.get("room");
        if (room == null || room.isBlank() || !room.startsWith("meeting-")) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid room."));
        }
        User user = userOpt.get();

        // Only the meeting creator or a member of the meeting's conversation may
        // join its media room — otherwise any authenticated user could mint a
        // token for an arbitrary meeting-* room and intrude on a meeting.
        // (Authorization runs before the media-config check so unauthenticated
        //  or unauthorized callers can't probe whether media is configured.)
        UUID meetingId;
        try {
            meetingId = UUID.fromString(room.substring("meeting-".length()));
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid room."));
        }
        var meetingOpt = meetingRepository.findById(meetingId);
        if (meetingOpt.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Meeting not found."));
        }
        Meeting meeting = meetingOpt.get();
        boolean isCreator = meeting.getCreatorId().equals(user.getId());
        boolean isMember = meeting.getConversationId() != null
                && memberRepository.findByConversationIdAndUserId(meeting.getConversationId(), user.getId()).isPresent();
        String joinToken = body.get("joinToken");
        boolean hasValidJoinToken = joinToken != null
                && !joinToken.isBlank()
                && ("/meeting/" + joinToken).equals(meeting.getJoinUrl());
        if (!isCreator && !isMember && !hasValidJoinToken) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not part of this meeting."));
        }
        if (!mediaTokenService.isConfigured()) {
            return ResponseEntity.status(503).body(Map.of(
                    "success", false, "message", "Real-time media is not configured on this server."));
        }
        String token = mediaTokenService.mintToken(
                room, user.getId().toString(), user.getDisplayName(), 3600, true, true, true);
        if (token == null) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to mint media token."));
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of("url", mediaTokenService.getUrl(), "token", token, "room", room)
        ));
    }

    @PostMapping
    public ResponseEntity<?> createMeeting(@RequestBody CreateMeetingRequest body,
                                            HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        if (body.getTitle() == null || body.getTitle().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Title is required."));
        }
        if (body.getStartTime() == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Start time is required."));
        }

        User user = userOpt.get();
        String joinToken = UUID.randomUUID().toString().replace("-", "");

        Meeting meeting = new Meeting();
        meeting.setCreatorId(user.getId());
        meeting.setTitle(body.getTitle());
        meeting.setStartTime(body.getStartTime());
        meeting.setJoinUrl("/meeting/" + joinToken);
        meeting.setStatus("SCHEDULED");
        meeting.setConversationId(body.getConversationId());

        meeting = meetingRepository.save(meeting);

        return ResponseEntity.ok(Map.of("success", true, "data", toDto(meeting)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getMeeting(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }

        return ResponseEntity.ok(Map.of("success", true, "data", toDto(opt.get())));
    }

    @GetMapping
    public ResponseEntity<?> listMeetings(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        List<Meeting> meetings = new ArrayList<>(meetingRepository.findByUserId(userOpt.get().getId()));
        meetings.sort((a, b) -> {
            if (a.getStartTime() == null && b.getStartTime() == null) return 0;
            if (a.getStartTime() == null) return 1;
            if (b.getStartTime() == null) return -1;
            return b.getStartTime().compareTo(a.getStartTime());
        });
        List<MeetingDto> dtos = meetings.stream().map(this::toDto).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", dtos));
    }

    /**
     * Resolve a public join link ({@code /meeting/<token>}) to its meeting so
     * the SPA can render a join screen. Only minimal, non-sensitive fields are
     * returned; actually entering the media room still requires a room-token,
     * which enforces creator/conversation-member authorization.
     */
    @GetMapping("/join/{token}")
    public ResponseEntity<?> resolveJoinLink(@PathVariable String token, HttpServletRequest request) {
        var opt = meetingRepository.findByJoinUrl("/meeting/" + token);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting link is invalid or has expired."));
        }

        Meeting meeting = opt.get();
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting has ended."));
        }

        return ResponseEntity.ok(Map.of("success", true, "data", toDto(meeting)));
    }

    /**
     * Email a meeting invitation to one or more addresses. Only the meeting
     * creator or a member of the meeting's conversation may send invites.
     * Returns per-recipient delivery status so the UI never fakes delivery.
     */
    @PostMapping("/{id}/invite-email")
    public ResponseEntity<?> inviteByEmail(@PathVariable UUID id,
                                           @RequestBody Map<String, Object> body,
                                           HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        List<String> targets = new java.util.ArrayList<>();
        Object single = body.get("email");
        if (single instanceof String s && !s.isBlank()) {
            targets.add(s.trim());
        }
        Object batch = body.get("emails");
        if (batch instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof String s && !s.isBlank()) {
                    String trimmed = s.trim();
                    if (!targets.contains(trimmed)) targets.add(trimmed);
                }
            }
        }
        if (targets.isEmpty() || targets.stream().anyMatch(e -> !e.contains("@"))) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "At least one valid email address is required."));
        }
        if (targets.size() > 25) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Maximum 25 recipients per invite batch."));
        }

        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }

        Meeting meeting = opt.get();
        User user = userOpt.get();
        boolean isCreator = meeting.getCreatorId().equals(user.getId());
        boolean isMember = meeting.getConversationId() != null
                && memberRepository.findByConversationIdAndUserId(meeting.getConversationId(), user.getId()).isPresent();
        if (!isCreator && !isMember) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not part of this meeting."));
        }
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting has ended."));
        }

        String startStr = meeting.getStartTime() != null ? meeting.getStartTime().toString() : null;
        List<Map<String, Object>> results = new java.util.ArrayList<>();
        boolean allSent = true;
        for (String targetEmail : targets) {
            boolean sent = authEmailService.sendMeetingInvite(
                    targetEmail,
                    meeting.getTitle(),
                    meeting.getJoinUrl(),
                    user.getDisplayName(),
                    startStr);
            if (!sent) allSent = false;
            results.add(Map.of("email", targetEmail, "sent", sent));

            if (userRepository != null && notificationService != null) {
                userRepository.findByEmail(targetEmail.toLowerCase()).ifPresent(invitedUser ->
                        notificationService.createNotification(
                                invitedUser.getId(),
                                "meeting_invite",
                                "Meeting invite: " + meeting.getTitle(),
                                user.getDisplayName() + " invited you to join a Vybe meeting.",
                                meeting.getId(),
                                "MEETING"
                        )
                );
            }
        }

        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("sent", allSent, "results", results)));
    }

    /**
     * Regenerate the meeting's join link token, immediately invalidating the previous link.
     * Only the meeting creator may regenerate the link.
     */
    @PostMapping("/{id}/regenerate-link")
    public ResponseEntity<?> regenerateLink(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }

        Meeting meeting = opt.get();
        if (!meeting.getCreatorId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only the creator can regenerate the meeting link."));
        }
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "Cannot regenerate link for a closed meeting."));
        }

        meeting.setJoinUrl("/meeting/" + UUID.randomUUID().toString().replace("-", ""));
        meeting = meetingRepository.save(meeting);
        return ResponseEntity.ok(Map.of("success", true, "data", toDto(meeting)));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<?> updateMeeting(@PathVariable UUID id,
                                           @RequestBody CreateMeetingRequest body,
                                           HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }

        Meeting meeting = opt.get();
        if (!meeting.getCreatorId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only the creator can edit this meeting."));
        }
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(400).body(Map.of("success", false, "message", "Cannot edit a closed meeting."));
        }

        if (body.getTitle() != null && !body.getTitle().isBlank()) {
            meeting.setTitle(body.getTitle().trim());
        }
        if (body.getStartTime() != null) {
            meeting.setStartTime(body.getStartTime());
        }
        meeting = meetingRepository.save(meeting);

        return ResponseEntity.ok(Map.of("success", true, "data", toDto(meeting)));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<?> updateStatus(@PathVariable UUID id,
                                           @RequestBody Map<String, String> body,
                                           HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }

        Meeting meeting = opt.get();
        if (!meeting.getCreatorId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Only the creator can change meeting status."));
        }

        String newStatus = body.get("status");
        if (newStatus == null || newStatus.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Status is required."));
        }

        List<String> validStatuses = List.of("SCHEDULED", "ACTIVE", "ENDED", "CANCELLED");
        if (!validStatuses.contains(newStatus)) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid status."));
        }

        meeting.setStatus(newStatus);
        if ("ENDED".equals(newStatus) || "CANCELLED".equals(newStatus)) {
            meeting.setEndTime(Instant.now());
        }
        meeting = meetingRepository.save(meeting);

        return ResponseEntity.ok(Map.of("success", true, "data", toDto(meeting)));
    }

    private MeetingDto toDto(Meeting meeting) {
        MeetingDto dto = new MeetingDto();
        dto.setId(meeting.getId());
        dto.setCreatorId(meeting.getCreatorId());
        dto.setTitle(meeting.getTitle());
        dto.setStartTime(meeting.getStartTime());
        dto.setEndTime(meeting.getEndTime());
        dto.setJoinUrl(meeting.getJoinUrl());
        dto.setStatus(meeting.getStatus());
        dto.setConversationId(meeting.getConversationId());
        dto.setCreatedAt(meeting.getCreatedAt());
        return dto;
    }
}
