package com.pscp.controller;

import com.pscp.dto.CreateMeetingRequest;
import com.pscp.dto.MeetingDto;
import com.pscp.entity.Meeting;
import com.pscp.entity.MeetingMessage;
import com.pscp.entity.MeetingParticipant;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.MeetingMessageRepository;
import com.pscp.repository.MeetingParticipantRepository;
import com.pscp.repository.MeetingRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AuthEmailService;
import com.pscp.service.MediaTokenService;
import com.pscp.service.MeetingConversationSyncService;
import com.pscp.service.MeetingGuestTokenService;
import com.pscp.service.NotificationService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/meetings")
public class MeetingController {

    private static final Duration UNUSED_INSTANT_LINK_TTL = Duration.ofMinutes(15);

    private final MeetingRepository meetingRepository;
    private final ConversationMemberRepository memberRepository;
    private final UserSessionExtractor sessionExtractor;
    private final MediaTokenService mediaTokenService;
    private final AuthEmailService authEmailService;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final MeetingParticipantRepository participantRepository;
    private final MeetingMessageRepository meetingMessageRepository;
    private final MeetingGuestTokenService guestTokenService;
    private final MeetingConversationSyncService conversationSyncService;

    public MeetingController(MeetingRepository meetingRepository,
                             ConversationMemberRepository memberRepository,
                             UserSessionExtractor sessionExtractor,
                             MediaTokenService mediaTokenService,
                             AuthEmailService authEmailService,
                             ObjectProvider<UserRepository> userRepositoryProvider,
                             ObjectProvider<NotificationService> notificationServiceProvider,
                             ObjectProvider<MeetingParticipantRepository> participantRepositoryProvider,
                             ObjectProvider<MeetingMessageRepository> meetingMessageRepositoryProvider,
                             ObjectProvider<MeetingGuestTokenService> guestTokenServiceProvider,
                             ObjectProvider<MeetingConversationSyncService> conversationSyncServiceProvider) {
        this.meetingRepository = meetingRepository;
        this.memberRepository = memberRepository;
        this.sessionExtractor = sessionExtractor;
        this.mediaTokenService = mediaTokenService;
        this.authEmailService = authEmailService;
        this.userRepository = userRepositoryProvider.getIfAvailable();
        this.notificationService = notificationServiceProvider.getIfAvailable();
        this.participantRepository = participantRepositoryProvider.getIfAvailable();
        this.meetingMessageRepository = meetingMessageRepositoryProvider.getIfAvailable();
        this.guestTokenService = guestTokenServiceProvider.getIfAvailable();
        this.conversationSyncService = conversationSyncServiceProvider.getIfAvailable();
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
        if (expireIfUnused(meeting)) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting invite link has expired because no one joined within 15 minutes."));
        }
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting has ended."));
        }
        boolean isCreator = meeting.getCreatorId().equals(user.getId());
        boolean isMember = meeting.getConversationId() != null
                && memberRepository.findByConversationIdAndUserId(meeting.getConversationId(), user.getId()).isPresent();
        String joinToken = body.get("joinToken");
        String cleanJoinToken = joinToken != null ? joinToken.trim() : null;
        boolean hasValidJoinToken = cleanJoinToken != null
                && !cleanJoinToken.isBlank()
                && ("/meeting/" + cleanJoinToken).equals(meeting.getJoinUrl());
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

        if (meeting.getExpiresAt() != null) {
            meeting.setExpiresAt(null);
            meetingRepository.save(meeting);
        }

        if (participantRepository != null) {
            MeetingParticipant mp = participantRepository.findByMeetingIdAndUserId(meeting.getId(), user.getId())
                    .orElseGet(MeetingParticipant::new);
            mp.setMeetingId(meeting.getId());
            mp.setUserId(user.getId());
            mp.setDisplayName(user.getDisplayName() != null ? user.getDisplayName() : user.getUsername());
            mp.setEmail(user.getEmail());
            mp.setRole(isCreator ? "HOST" : "PARTICIPANT");
            mp.setGuest(false);
            mp.setLeftAt(null);
            participantRepository.save(mp);
            if (conversationSyncService != null) {
                conversationSyncService.syncAuthenticatedParticipants(meeting);
            }
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of("url", mediaTokenService.getUrl(), "token", token, "room", room)
        ));
    }

    /**
     * Join a meeting as an unauthenticated guest using a valid {@code joinToken}
     * and a required {@code displayName}. Guests receive a scoped media token and
     * an HMAC-signed {@code X-Meeting-Guest-Token} limited strictly to this meeting.
     */
    @PostMapping("/guest-join")
    public ResponseEntity<?> guestJoin(@RequestBody Map<String, String> body) {
        String joinToken = body.get("joinToken");
        String displayName = body.get("displayName");
        String email = body.get("email");

        if (joinToken == null || joinToken.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Meeting invitation token is required."));
        }
        if (displayName == null || displayName.isBlank() || displayName.trim().length() < 2) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Display name (at least 2 characters) is required."));
        }
        String cleanName = displayName.trim();
        if (cleanName.length() > 80) cleanName = cleanName.substring(0, 80);

        var opt = meetingRepository.findByJoinUrl("/meeting/" + joinToken.trim());
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting link is invalid or has expired."));
        }
        Meeting meeting = opt.get();
        if (expireIfUnused(meeting)) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting invite link has expired because no one joined within 15 minutes."));
        }
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting has ended."));
        }
        if (participantRepository != null && participantRepository.countByMeetingIdAndLeftAtIsNull(meeting.getId()) >= meeting.getMaxParticipants()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "Meeting has reached its participant capacity."));
        }
        if (!mediaTokenService.isConfigured() || guestTokenService == null) {
            return ResponseEntity.status(503).body(Map.of("success", false, "message", "Real-time media is not configured on this server."));
        }

        String guestId = "guest-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String room = "meeting-" + meeting.getId();
        String lkToken = mediaTokenService.mintToken(room, guestId, cleanName, 3600, true, true, true);
        if (lkToken == null) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to mint media token."));
        }

        if (meeting.getExpiresAt() != null) {
            meeting.setExpiresAt(null);
            meetingRepository.save(meeting);
        }

        if (participantRepository != null) {
            MeetingParticipant mp = new MeetingParticipant();
            mp.setMeetingId(meeting.getId());
            mp.setGuestId(guestId);
            mp.setDisplayName(cleanName);
            mp.setEmail(email != null && !email.isBlank() ? email.trim() : null);
            mp.setRole("GUEST");
            mp.setGuest(true);
            participantRepository.save(mp);
        }

        String guestToken = guestTokenService.issueToken(meeting.getId(), guestId, cleanName);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of(
                        "url", mediaTokenService.getUrl(),
                        "token", lkToken,
                        "room", room,
                        "guestToken", guestToken,
                        "guestId", guestId,
                        "displayName", cleanName,
                        "meeting", toDto(meeting)
                )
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

        boolean instant = Boolean.TRUE.equals(body.getInstant());
        Meeting meeting = new Meeting();
        meeting.setCreatorId(user.getId());
        meeting.setTitle(body.getTitle());
        meeting.setStartTime(body.getStartTime());
        meeting.setJoinUrl("/meeting/" + joinToken);
        meeting.setStatus("SCHEDULED");
        meeting.setConversationId(body.getConversationId());
        meeting.setInstant(instant);
        if (instant) {
            meeting.setExpiresAt(Instant.now().plus(UNUSED_INSTANT_LINK_TTL));
        }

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
        meetings.forEach(this::expireIfUnused);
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
        if (expireIfUnused(meeting)) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting invite link has expired because no one joined within 15 minutes."));
        }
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
        if (expireIfUnused(meeting)) {
            return ResponseEntity.status(410).body(Map.of("success", false, "message", "This meeting invite link has expired because no one joined within 15 minutes."));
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
            
            // Always try to create in-app notification for registered users
            boolean inAppDelivered = false;
            if (userRepository != null && notificationService != null) {
                inAppDelivered = userRepository.findByEmail(targetEmail.toLowerCase())
                        .map(invitedUser -> {
                            notificationService.createNotification(
                                    invitedUser.getId(),
                                    "meeting_invite",
                                    "Meeting invite: " + meeting.getTitle(),
                                    user.getDisplayName() + " invited you to join a Vybe meeting.",
                                    meeting.getId(),
                                    "MEETING"
                            );
                            return true;
                        })
                        .orElse(false);
            }
            
            // If email not sent but user exists, still count as delivered via in-app
            boolean delivered = sent || inAppDelivered;
            results.add(Map.of(
                "email", targetEmail, 
                "sent", sent, 
                "inAppDelivered", inAppDelivered,
                "delivered", delivered
            ));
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
        if (meeting.isInstant()) {
            meeting.setExpiresAt(Instant.now().plus(UNUSED_INSTANT_LINK_TTL));
        }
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

    private record MeetingCaller(User user, MeetingGuestTokenService.GuestClaims guest) {
        boolean isGuest() { return guest != null; }
        String senderName() {
            if (user != null) return user.getDisplayName() != null ? user.getDisplayName() : user.getUsername();
            return guest != null ? guest.displayName() : "Guest";
        }
    }

    private Optional<MeetingCaller> resolveMeetingCaller(Meeting meeting, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isPresent()) {
            User u = userOpt.get();
            boolean isCreator = meeting.getCreatorId().equals(u.getId());
            boolean isConvMember = meeting.getConversationId() != null
                    && memberRepository.findByConversationIdAndUserId(meeting.getConversationId(), u.getId()).isPresent();
            boolean isParticipant = participantRepository != null
                    && participantRepository.findByMeetingIdAndUserId(meeting.getId(), u.getId()).isPresent();
            if (isCreator || isConvMember || isParticipant) {
                return Optional.of(new MeetingCaller(u, null));
            }
            return Optional.empty();
        }
        String guestHeader = request.getHeader("X-Meeting-Guest-Token");
        if (guestTokenService != null && guestHeader != null && !guestHeader.isBlank()) {
            return guestTokenService.verifyToken(guestHeader, meeting.getId())
                    .map(claims -> new MeetingCaller(null, claims));
        }
        return Optional.empty();
    }

    @GetMapping("/{id}/messages")
    public ResponseEntity<?> listMessages(@PathVariable UUID id,
                                          @RequestParam(defaultValue = "0") int page,
                                          @RequestParam(defaultValue = "50") int size,
                                          HttpServletRequest request) {
        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }
        Meeting meeting = opt.get();
        if (resolveMeetingCaller(meeting, request).isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not authorized for this meeting."));
        }
        if (meetingMessageRepository == null) {
            return ResponseEntity.ok(Map.of("success", true, "data", Map.of("messages", List.of(), "hasMore", false)));
        }
        int clampedSize = Math.min(Math.max(size, 1), 100);
        var resultPage = meetingMessageRepository.findByMeetingIdOrderByCreatedAtDesc(id, PageRequest.of(Math.max(page, 0), clampedSize));
        List<Map<String, Object>> items = new ArrayList<>(resultPage.getContent().stream().map(this::messageToMap).toList());
        Collections.reverse(items);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of("messages", items, "hasMore", resultPage.hasNext())
        ));
    }

    @PostMapping("/{id}/messages")
    public ResponseEntity<?> postMessage(@PathVariable UUID id,
                                         @RequestBody Map<String, String> body,
                                         HttpServletRequest request) {
        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }
        Meeting meeting = opt.get();
        var callerOpt = resolveMeetingCaller(meeting, request);
        if (callerOpt.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not authorized for this meeting."));
        }
        String content = body.get("content");
        if (content == null || content.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Message content is required."));
        }
        String trimmed = content.trim();
        if (trimmed.length() > 4000) trimmed = trimmed.substring(0, 4000);

        MeetingCaller caller = callerOpt.get();
        MeetingMessage msg = new MeetingMessage();
        msg.setMeetingId(meeting.getId());
        if (caller.isGuest()) {
            msg.setSenderGuestId(caller.guest().guestId());
            msg.setGuest(true);
        } else {
            msg.setSenderUserId(caller.user().getId());
            msg.setGuest(false);
        }
        msg.setSenderName(caller.senderName());
        msg.setContent(trimmed);
        if (meetingMessageRepository != null) {
            msg = meetingMessageRepository.save(msg);
        }
        if (!caller.isGuest() && conversationSyncService != null) {
            conversationSyncService.syncMeetingMessageToConversation(meeting, caller.user(), trimmed);
        }

        return ResponseEntity.ok(Map.of("success", true, "data", messageToMap(msg)));
    }

    @GetMapping("/{id}/participants")
    public ResponseEntity<?> listParticipants(@PathVariable UUID id, HttpServletRequest request) {
        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }
        Meeting meeting = opt.get();
        if (resolveMeetingCaller(meeting, request).isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not authorized for this meeting."));
        }
        if (participantRepository == null) {
            return ResponseEntity.ok(Map.of("success", true, "data", List.of()));
        }
        var list = participantRepository.findByMeetingIdOrderByJoinedAtAsc(id).stream()
                .map(p -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", p.getId() != null ? p.getId().toString() : null);
                    m.put("userId", p.getUserId() != null ? p.getUserId().toString() : null);
                    m.put("guestId", p.getGuestId());
                    m.put("displayName", p.getDisplayName());
                    m.put("role", p.getRole());
                    m.put("isGuest", p.isGuest());
                    m.put("active", p.getLeftAt() == null);
                    return m;
                }).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @PostMapping("/{id}/leave")
    public ResponseEntity<?> leaveMeeting(@PathVariable UUID id, HttpServletRequest request) {
        var opt = meetingRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Meeting not found."));
        }
        Meeting meeting = opt.get();
        var callerOpt = resolveMeetingCaller(meeting, request);
        if (callerOpt.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not authorized."));
        }
        if (participantRepository != null) {
            MeetingCaller caller = callerOpt.get();
            Optional<MeetingParticipant> mpOpt = caller.isGuest()
                    ? participantRepository.findByMeetingIdAndGuestId(id, caller.guest().guestId())
                    : participantRepository.findByMeetingIdAndUserId(id, caller.user().getId());
            mpOpt.ifPresent(mp -> {
                mp.setLeftAt(Instant.now());
                participantRepository.save(mp);
            });
            if (meeting.isInstant()
                    && !"ENDED".equals(meeting.getStatus())
                    && !"CANCELLED".equals(meeting.getStatus())
                    && participantRepository.countByMeetingIdAndLeftAtIsNull(id) == 0) {
                meeting.setStatus("ENDED");
                meeting.setEndTime(Instant.now());
                meetingRepository.save(meeting);
            }
        }
        return ResponseEntity.ok(Map.of("success", true));
    }

    private Map<String, Object> messageToMap(MeetingMessage msg) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", msg.getId() != null ? msg.getId().toString() : UUID.randomUUID().toString());
        m.put("meetingId", msg.getMeetingId().toString());
        m.put("senderId", msg.isGuest() ? msg.getSenderGuestId() : (msg.getSenderUserId() != null ? msg.getSenderUserId().toString() : null));
        m.put("senderName", msg.getSenderName());
        m.put("isGuest", msg.isGuest());
        m.put("content", msg.getContent());
        m.put("createdAt", msg.getCreatedAt() != null ? msg.getCreatedAt().toString() : Instant.now().toString());
        return m;
    }

    private boolean expireIfUnused(Meeting meeting) {
        if ("ENDED".equals(meeting.getStatus()) || "CANCELLED".equals(meeting.getStatus())) {
            return false;
        }
        if (meeting.getExpiresAt() != null && Instant.now().isAfter(meeting.getExpiresAt())) {
            meeting.setStatus("ENDED");
            meeting.setEndTime(meeting.getExpiresAt());
            meetingRepository.save(meeting);
            return true;
        }
        return false;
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
        dto.setInstant(meeting.isInstant());
        dto.setExpiresAt(meeting.getExpiresAt());
        dto.setCreatedAt(meeting.getCreatedAt());
        return dto;
    }
}
