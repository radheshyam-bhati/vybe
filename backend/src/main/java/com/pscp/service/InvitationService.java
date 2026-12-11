package com.pscp.service;

import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.entity.FriendRequest;
import com.pscp.entity.Friendship;
import com.pscp.entity.Invitation;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.InvitationRepository;
import com.pscp.repository.UserRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class InvitationService {

    private static final int MAX_PENDING_PER_USER = 25;
    private static final Duration INVITE_TTL = Duration.ofDays(7);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final InvitationRepository invitationRepository;
    private final UserRepository userRepository;
    private final FriendRequestRepository friendRequestRepository;
    private final FriendshipRepository friendshipRepository;
    private final AuthEmailService authEmailService;
    private final NotificationService notificationService;
    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository conversationMemberRepository;

    public InvitationService(InvitationRepository invitationRepository,
                             UserRepository userRepository,
                             FriendRequestRepository friendRequestRepository,
                             FriendshipRepository friendshipRepository,
                             AuthEmailService authEmailService,
                             NotificationService notificationService,
                             ObjectProvider<ConversationRepository> conversationRepositoryProvider,
                             ObjectProvider<ConversationMemberRepository> conversationMemberRepositoryProvider) {
        this.invitationRepository = invitationRepository;
        this.userRepository = userRepository;
        this.friendRequestRepository = friendRequestRepository;
        this.friendshipRepository = friendshipRepository;
        this.authEmailService = authEmailService;
        this.notificationService = notificationService;
        this.conversationRepository = conversationRepositoryProvider.getIfAvailable();
        this.conversationMemberRepository = conversationMemberRepositoryProvider.getIfAvailable();
    }

    public String generateToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Transactional
    public Map<String, Object> createDirectInviteLink(User inviter, String personalMessage) {
        long pendingCount = invitationRepository.countByInviterIdAndStatus(inviter.getId(), "PENDING");
        if (pendingCount >= MAX_PENDING_PER_USER) {
            throw new IllegalStateException("You have reached the maximum number of pending invitations (" + MAX_PENDING_PER_USER + ").");
        }
        String token = generateToken();
        Invitation invite = new Invitation();
        invite.setInviter(inviter);
        invite.setRecipientEmail("link:" + UUID.randomUUID());
        invite.setMessage(personalMessage != null && !personalMessage.isBlank() ? personalMessage.trim() : null);
        invite.setToken(token);
        invite.setStatus("PENDING");
        invite.setExpiresAt(Instant.now().plus(INVITE_TTL));
        invite = invitationRepository.save(invite);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("token", token);
        res.put("joinUrl", "/chat-invite/" + token);
        res.put("invitation", toDto(invite));
        return res;
    }

    @Transactional
    public Map<String, Object> redeemLinkForUser(String token, User currentUser) {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("Invite token is required.");
        }
        Invitation invite = invitationRepository.findByToken(token.trim())
                .filter(inv -> "PENDING".equals(inv.getStatus()) && inv.getExpiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> new NoSuchElementException("Chat invite link is invalid or has expired."));

        User inviter = invite.getInviter();
        if (inviter == null) {
            throw new NoSuchElementException("Inviter account no longer exists.");
        }
        if (inviter.getId().equals(currentUser.getId())) {
            throw new IllegalArgumentException("You cannot use your own chat invite link.");
        }

        invite.setStatus("ACCEPTED");
        invite.setAcceptedUserId(currentUser.getId());
        invite.setAcceptedAt(Instant.now());
        invitationRepository.save(invite);

        Conversation conv = connectUsersAndEnsureDm(inviter, currentUser);
        notificationService.createNotification(
                inviter.getId(),
                "invitation_accepted",
                currentUser.getDisplayName() + " joined via your chat link",
                currentUser.getDisplayName() + " is now in your contacts & chat.",
                currentUser.getId(),
                "USER"
        );

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("conversationId", conv != null ? conv.getId().toString() : null);
        res.put("inviterId", inviter.getId().toString());
        res.put("inviterName", inviter.getDisplayName());
        return res;
    }

    @Transactional
    public Map<String, Object> inviteOrLookup(User inviter, String rawEmail, String personalMessage) {
        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        if (email.equalsIgnoreCase(inviter.getEmail())) {
            throw new IllegalArgumentException("You cannot invite yourself.");
        }

        var existingUserOpt = userRepository.findByEmail(email);
        if (existingUserOpt.isPresent()) {
            User target = existingUserOpt.get();
            String connectionStatus = resolveConnectionStatus(inviter.getId(), target.getId());
            Map<String, Object> userSummary = new LinkedHashMap<>();
            userSummary.put("id", target.getId().toString());
            userSummary.put("username", target.getUsername());
            userSummary.put("displayName", target.getDisplayName());
            userSummary.put("avatarUrl", target.getAvatarUrl());
            userSummary.put("connectionStatus", connectionStatus);
            return Map.of("exists", true, "user", userSummary);
        }

        // Rate limit active pending invitations per user
        long pendingCount = invitationRepository.countByInviterIdAndStatus(inviter.getId(), "PENDING");
        if (pendingCount >= MAX_PENDING_PER_USER) {
            throw new IllegalStateException("You have reached the maximum number of pending invitations (" + MAX_PENDING_PER_USER + ").");
        }

        var existingInviteOpt = invitationRepository
                .findByInviterIdAndRecipientEmailIgnoreCaseAndStatus(inviter.getId(), email, "PENDING");

        Invitation invite;
        if (existingInviteOpt.isPresent()) {
            invite = existingInviteOpt.get();
            if (invite.getExpiresAt().isAfter(Instant.now())) {
                throw new IllegalStateException("An active invitation is already pending for this email.");
            }
            invite.setStatus("EXPIRED");
            invitationRepository.save(invite);
        }

        invite = new Invitation();
        invite.setInviter(inviter);
        invite.setRecipientEmail(email);
        invite.setMessage(personalMessage != null && !personalMessage.isBlank() ? personalMessage.trim() : null);
        invite.setToken(generateToken());
        invite.setStatus("PENDING");
        invite.setExpiresAt(Instant.now().plus(INVITE_TTL));
        invite = invitationRepository.save(invite);

        boolean emailSent = authEmailService.sendVybeInvitation(
                email, inviter.getDisplayName(), invite.getMessage(), invite.getToken());

        return Map.of(
                "exists", false,
                "emailSent", emailSent,
                "invitation", toDto(invite)
        );
    }

    @Transactional
    public List<Map<String, Object>> listForInviter(UUID inviterId) {
        List<Invitation> list = invitationRepository.findByInviterIdOrderByCreatedAtDesc(inviterId);
        Instant now = Instant.now();
        for (Invitation inv : list) {
            if ("PENDING".equals(inv.getStatus()) && inv.getExpiresAt().isBefore(now)) {
                inv.setStatus("EXPIRED");
                invitationRepository.save(inv);
            }
        }
        return list.stream().map(this::toDto).toList();
    }

    @Transactional
    public Map<String, Object> resend(UUID id, User inviter) {
        Invitation invite = invitationRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Invitation not found."));
        if (!invite.getInviter().getId().equals(inviter.getId())) {
            throw new SecurityException("Not your invitation.");
        }
        if ("ACCEPTED".equals(invite.getStatus()) || "CANCELLED".equals(invite.getStatus())) {
            throw new IllegalStateException("Cannot resend an " + invite.getStatus().toLowerCase() + " invitation.");
        }
        invite.setToken(generateToken());
        invite.setStatus("PENDING");
        invite.setExpiresAt(Instant.now().plus(INVITE_TTL));
        invite = invitationRepository.save(invite);

        boolean emailSent = authEmailService.sendVybeInvitation(
                invite.getRecipientEmail(), inviter.getDisplayName(), invite.getMessage(), invite.getToken());

        Map<String, Object> result = new LinkedHashMap<>(toDto(invite));
        result.put("emailSent", emailSent);
        return result;
    }

    @Transactional
    public void cancel(UUID id, User inviter) {
        Invitation invite = invitationRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Invitation not found."));
        if (!invite.getInviter().getId().equals(inviter.getId())) {
            throw new SecurityException("Not your invitation.");
        }
        if ("ACCEPTED".equals(invite.getStatus())) {
            throw new IllegalStateException("Cannot cancel an already accepted invitation.");
        }
        invite.setStatus("CANCELLED");
        invitationRepository.save(invite);
    }

    @Transactional(readOnly = true)
    public Optional<Map<String, Object>> validateToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        return invitationRepository.findByToken(token.trim())
                .filter(inv -> "PENDING".equals(inv.getStatus()) && inv.getExpiresAt().isAfter(Instant.now()))
                .map(inv -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    boolean isDirectLink = inv.getRecipientEmail() != null && inv.getRecipientEmail().startsWith("link:");
                    m.put("valid", true);
                    m.put("isDirectLink", isDirectLink);
                    m.put("recipientEmail", isDirectLink ? "" : inv.getRecipientEmail());
                    m.put("inviterName", inv.getInviter().getDisplayName());
                    m.put("inviterUsername", inv.getInviter().getUsername() != null ? inv.getInviter().getUsername() : "");
                    m.put("inviterAvatarUrl", inv.getInviter().getAvatarUrl() != null ? inv.getInviter().getAvatarUrl() : "");
                    m.put("message", inv.getMessage() != null ? inv.getMessage() : "");
                    return m;
                });
    }

    @Transactional
    public void redeemForNewUser(User newUser, String inviteToken) {
        if (newUser == null) return;
        Instant now = Instant.now();
        List<Invitation> matched = new ArrayList<>();

        if (inviteToken != null && !inviteToken.isBlank()) {
            invitationRepository.findByToken(inviteToken.trim())
                    .filter(inv -> "PENDING".equals(inv.getStatus()) && inv.getExpiresAt().isAfter(now))
                    .ifPresent(matched::add);
        }

        // Also match any pending invitations addressed to the new user's verified/registered email
        if (newUser.getEmail() != null) {
            for (Invitation inv : invitationRepository.findByRecipientEmailIgnoreCaseAndStatus(newUser.getEmail(), "PENDING")) {
                if (inv.getExpiresAt().isAfter(now) && matched.stream().noneMatch(m -> m.getId().equals(inv.getId()))) {
                    matched.add(inv);
                }
            }
        }

        for (Invitation inv : matched) {
            inv.setStatus("ACCEPTED");
            inv.setAcceptedUserId(newUser.getId());
            inv.setAcceptedAt(now);
            invitationRepository.save(inv);

            User inviter = inv.getInviter();
            if (inviter != null && !inviter.getId().equals(newUser.getId())) {
                connectUsersAndEnsureDm(inviter, newUser);

                notificationService.createNotification(
                        inviter.getId(),
                        "invitation_accepted",
                        newUser.getDisplayName() + " joined Vybe",
                        newUser.getDisplayName() + " accepted your invitation and is now in your contacts & chat.",
                        newUser.getId(),
                        "USER"
                );
                notificationService.createNotification(
                        newUser.getId(),
                        "invitation_accepted",
                        "Connected with " + inviter.getDisplayName(),
                        inviter.getDisplayName() + " invited you to Vybe. You can now message and call each other.",
                        inviter.getId(),
                        "USER"
                );
                authEmailService.sendInvitationAccepted(inviter.getEmail(), newUser.getDisplayName());
            }
        }
    }

    private Conversation connectUsersAndEnsureDm(User inviter, User targetUser) {
        if (!friendshipRepository.existsByUserIdAndFriendId(inviter.getId(), targetUser.getId())) {
            Friendship f1 = new Friendship();
            f1.setUser(inviter);
            f1.setFriend(targetUser);
            friendshipRepository.save(f1);
        }
        if (!friendshipRepository.existsByUserIdAndFriendId(targetUser.getId(), inviter.getId())) {
            Friendship f2 = new Friendship();
            f2.setUser(targetUser);
            f2.setFriend(inviter);
            friendshipRepository.save(f2);
        }
        return ensureDirectConversation(inviter, targetUser);
    }

    private Conversation ensureDirectConversation(User inviter, User newUser) {
        if (conversationRepository == null || conversationMemberRepository == null) return null;
        var existingMemberships = conversationMemberRepository.findByUserId(inviter.getId());
        for (var myMember : existingMemberships) {
            Conversation conv = myMember.getConversation();
            if (conv == null || conv.isGroup()) continue;
            var otherMembers = conversationMemberRepository.findByConversationId(conv.getId());
            boolean hasTarget = otherMembers.stream()
                    .anyMatch(m -> m.getUser() != null && m.getUser().getId().equals(newUser.getId()));
            if (hasTarget) return conv;
        }
        Conversation conv = new Conversation();
        conv.setDm(true);
        conv.setCreatedBy(inviter);
        conv = conversationRepository.save(conv);

        ConversationMember m1 = new ConversationMember();
        m1.setConversation(conv);
        m1.setUser(inviter);
        m1.setRole("MEMBER");
        conversationMemberRepository.save(m1);

        ConversationMember m2 = new ConversationMember();
        m2.setConversation(conv);
        m2.setUser(newUser);
        m2.setRole("MEMBER");
        conversationMemberRepository.save(m2);
        return conv;
    }

    private String resolveConnectionStatus(UUID meId, UUID targetId) {
        if (meId.equals(targetId)) return "SELF";
        if (friendshipRepository.existsByUserIdAndFriendId(meId, targetId)
                || friendshipRepository.existsByUserIdAndFriendId(targetId, meId)) {
            return "CONNECTED";
        }
        var sentOpt = friendRequestRepository.findBySenderIdAndReceiverId(meId, targetId);
        if (sentOpt.isPresent() && "PENDING".equals(sentOpt.get().getStatus())) {
            return "REQUEST_SENT";
        }
        var recvOpt = friendRequestRepository.findBySenderIdAndReceiverId(targetId, meId);
        if (recvOpt.isPresent() && "PENDING".equals(recvOpt.get().getStatus())) {
            return "REQUEST_RECEIVED";
        }
        return "NONE";
    }

    private Map<String, Object> toDto(Invitation inv) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", inv.getId().toString());
        dto.put("recipientEmail", inv.getRecipientEmail());
        dto.put("message", inv.getMessage());
        dto.put("status", inv.getStatus());
        dto.put("expiresAt", inv.getExpiresAt().toString());
        dto.put("createdAt", inv.getCreatedAt() != null ? inv.getCreatedAt().toString() : null);
        dto.put("acceptedAt", inv.getAcceptedAt() != null ? inv.getAcceptedAt().toString() : null);
        return dto;
    }
}
