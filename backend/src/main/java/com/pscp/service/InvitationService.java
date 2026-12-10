package com.pscp.service;

import com.pscp.entity.FriendRequest;
import com.pscp.entity.Invitation;
import com.pscp.entity.User;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.InvitationRepository;
import com.pscp.repository.UserRepository;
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

    public InvitationService(InvitationRepository invitationRepository,
                             UserRepository userRepository,
                             FriendRequestRepository friendRequestRepository,
                             FriendshipRepository friendshipRepository,
                             AuthEmailService authEmailService,
                             NotificationService notificationService) {
        this.invitationRepository = invitationRepository;
        this.userRepository = userRepository;
        this.friendRequestRepository = friendRequestRepository;
        this.friendshipRepository = friendshipRepository;
        this.authEmailService = authEmailService;
        this.notificationService = notificationService;
    }

    public String generateToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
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
                .map(inv -> Map.of(
                        "valid", true,
                        "recipientEmail", inv.getRecipientEmail(),
                        "inviterName", inv.getInviter().getDisplayName(),
                        "message", inv.getMessage() != null ? inv.getMessage() : ""
                ));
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
                // Create a pending connection request from inviter -> newUser if not already connected/requested
                boolean alreadyFriends = friendshipRepository.existsByUserIdAndFriendId(inviter.getId(), newUser.getId())
                        || friendshipRepository.existsByUserIdAndFriendId(newUser.getId(), inviter.getId());
                boolean alreadyRequested = friendRequestRepository.findBySenderIdAndReceiverId(inviter.getId(), newUser.getId()).isPresent()
                        || friendRequestRepository.findBySenderIdAndReceiverId(newUser.getId(), inviter.getId()).isPresent();

                if (!alreadyFriends && !alreadyRequested) {
                    FriendRequest fr = new FriendRequest();
                    fr.setSender(inviter);
                    fr.setReceiver(newUser);
                    fr.setStatus("PENDING");
                    friendRequestRepository.save(fr);
                }

                notificationService.createNotification(
                        inviter.getId(),
                        "invitation_accepted",
                        newUser.getDisplayName() + " joined Vybe",
                        newUser.getDisplayName() + " accepted your invitation and received your connection request.",
                        newUser.getId(),
                        "USER"
                );
                notificationService.createNotification(
                        newUser.getId(),
                        "friend_request",
                        "Connection request from " + inviter.getDisplayName(),
                        inviter.getDisplayName() + " invited you to Vybe. Accept to start messaging.",
                        inviter.getId(),
                        "USER"
                );
                authEmailService.sendInvitationAccepted(inviter.getEmail(), newUser.getDisplayName());
            }
        }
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
