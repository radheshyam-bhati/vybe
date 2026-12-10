package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.FriendRequestDto;
import com.pscp.dto.UserDto;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.NotificationService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@Tag(name = "Friend Requests", description = "Send, accept, decline, and cancel friend requests")
@RestController
@RequestMapping("/api/friend-requests")
public class FriendRequestController {

    private final FriendRequestRepository friendRequestRepository;
    private final FriendshipRepository friendshipRepository;
    private final UserRepository userRepository;
    private final UserSessionExtractor sessionExtractor;
    private final NotificationService notificationService;

    public FriendRequestController(FriendRequestRepository friendRequestRepository,
                                   FriendshipRepository friendshipRepository,
                                   UserRepository userRepository,
                                   UserSessionExtractor sessionExtractor,
                                   ObjectProvider<NotificationService> notificationServiceProvider) {
        this.friendRequestRepository = friendRequestRepository;
        this.friendshipRepository = friendshipRepository;
        this.userRepository = userRepository;
        this.sessionExtractor = sessionExtractor;
        this.notificationService = notificationServiceProvider.getIfAvailable();
    }

    @PostMapping
    public ResponseEntity<?> sendRequest(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String userIdStr = body.get("userId");
        if (userIdStr == null || userIdStr.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "userId is required."));
        }

        UUID targetId;
        try {
            targetId = UUID.fromString(userIdStr);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid userId format."));
        }

        var targetOpt = userRepository.findById(targetId);
        if (targetOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        var receiver = targetOpt.get();
        var sender = userOpt.get();

        if (sender.getId().equals(receiver.getId())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Cannot send friend request to yourself."));
        }

        if (friendRequestRepository.findBySenderIdAndReceiverId(sender.getId(), receiver.getId()).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "Friend request already sent."));
        }

        if (friendRequestRepository.findBySenderIdAndReceiverId(receiver.getId(), sender.getId()).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "User has already sent you a request."));
        }

        com.pscp.entity.FriendRequest fr = new com.pscp.entity.FriendRequest();
        fr.setSender(sender);
        fr.setReceiver(receiver);
        fr.setStatus("PENDING");
        friendRequestRepository.save(fr);

        if (notificationService != null) {
            notificationService.createNotification(
                    receiver.getId(),
                    "friend_request",
                    "New friend request from " + sender.getDisplayName(),
                    "@" + sender.getUsername() + " wants to connect with you on Vybe.",
                    sender.getId(),
                    "USER"
            );
        }

        return ResponseEntity.status(201).body(Map.of("success", true, "message", "Friend request sent."));
    }

    @PostMapping("/{id}/accept")
    public ResponseEntity<?> acceptRequest(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = friendRequestRepository.findById(id);
        if (opt.isEmpty() || !"PENDING".equals(opt.get().getStatus())) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Request not found."));
        }

        var fr = opt.get();
        if (!fr.getReceiver().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        fr.setStatus("ACCEPTED");
        friendRequestRepository.save(fr);

        com.pscp.entity.Friendship f1 = new com.pscp.entity.Friendship();
        f1.setUser(fr.getSender());
        f1.setFriend(fr.getReceiver());
        friendshipRepository.save(f1);

        com.pscp.entity.Friendship f2 = new com.pscp.entity.Friendship();
        f2.setUser(fr.getReceiver());
        f2.setFriend(fr.getSender());
        friendshipRepository.save(f2);

        if (notificationService != null) {
            notificationService.createNotification(
                    fr.getSender().getId(),
                    "friend_accepted",
                    fr.getReceiver().getDisplayName() + " accepted your request",
                    "You are now connected and can start messaging.",
                    fr.getReceiver().getId(),
                    "USER"
            );
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Friend request accepted."));
    }

    @PostMapping("/{id}/decline")
    public ResponseEntity<?> declineRequest(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = friendRequestRepository.findById(id);
        if (opt.isEmpty() || !"PENDING".equals(opt.get().getStatus())) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Request not found."));
        }

        var fr = opt.get();
        if (!fr.getReceiver().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        fr.setStatus("DECLINED");
        friendRequestRepository.save(fr);

        return ResponseEntity.ok(Map.of("success", true, "message", "Friend request declined."));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> cancelRequest(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = friendRequestRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Request not found."));
        }

        var fr = opt.get();
        if (!fr.getSender().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        friendRequestRepository.delete(fr);

        return ResponseEntity.ok(Map.of("success", true, "message", "Request cancelled."));
    }

    @GetMapping("/incoming")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getIncoming(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var requests = friendRequestRepository.findByReceiverId(userOpt.get().getId()).stream()
                .filter(fr -> "PENDING".equals(fr.getStatus()))
                .toList();
        var list = requests.stream().map(fr -> {
            FriendRequestDto dto = new FriendRequestDto();
            dto.setId(fr.getId());
            dto.setSender(UserDto.fromEntity(fr.getSender()));
            dto.setReceiver(UserDto.fromEntity(fr.getReceiver()));
            dto.setStatus(fr.getStatus());
            dto.setCreatedAt(fr.getCreatedAt());
            return dto;
        }).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @GetMapping("/outgoing")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getOutgoing(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var requests = friendRequestRepository.findBySenderId(userOpt.get().getId()).stream()
                .filter(fr -> "PENDING".equals(fr.getStatus()))
                .toList();
        var list = requests.stream().map(fr -> {
            FriendRequestDto dto = new FriendRequestDto();
            dto.setId(fr.getId());
            dto.setSender(UserDto.fromEntity(fr.getSender()));
            dto.setReceiver(UserDto.fromEntity(fr.getReceiver()));
            dto.setStatus(fr.getStatus());
            dto.setCreatedAt(fr.getCreatedAt());
            return dto;
        }).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }
}