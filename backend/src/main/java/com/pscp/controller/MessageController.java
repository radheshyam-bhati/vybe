package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.MessageSendRequest;
import com.pscp.entity.Message;
import com.pscp.entity.MessageReaction;
import com.pscp.entity.User;
import com.pscp.enums.Permission;
import com.pscp.repository.*;
import com.pscp.service.PermissionService;
import com.pscp.service.UserAuditService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@Tag(name = "Messages", description = "Send, receive, delete messages and manage reactions")
@RestController
@RequestMapping("/api")
public class MessageController {

    private final MessageRepository messageRepository;
    private final MessageReactionRepository reactionRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;
    private final PermissionService permissionService;
    private final UserSessionExtractor sessionExtractor;
    private final UserAuditService auditService;

    public MessageController(MessageRepository messageRepository,
                             MessageReactionRepository reactionRepository,
                             ConversationRepository conversationRepository,
                             ConversationMemberRepository memberRepository,
                             PermissionService permissionService,
                             UserSessionExtractor sessionExtractor,
                             UserAuditService auditService) {
        this.messageRepository = messageRepository;
        this.reactionRepository = reactionRepository;
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.permissionService = permissionService;
        this.sessionExtractor = sessionExtractor;
        this.auditService = auditService;
    }

    @PostMapping("/messages")
    public ResponseEntity<?> sendMessage(@Valid @RequestBody MessageSendRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User sender = userOpt.get();
        var membership = memberRepository.findByConversationIdAndUserId(body.getConversationId(), sender.getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member of this conversation."));
        }

        Message message = new Message();
        message.setConversation(membership.get().getConversation());
        message.setSender(sender);
        message.setEncryptedPayload(body.getCiphertext() != null ? body.getCiphertext().getBytes() : new byte[0]);
        message.setMessageType(body.getMessageType() != null ? body.getMessageType() : "text");

        if (body.getReplyToMessageId() != null) {
            var replyOpt = messageRepository.findById(body.getReplyToMessageId());
            replyOpt.ifPresent(message::setReplyToMessage);
        }

        message = messageRepository.save(message);

        return ResponseEntity.ok(Map.of("success", true, "data", messageToMap(message)));
    }

    @GetMapping("/conversations/{convId}/messages")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getMessages(@PathVariable UUID convId,
                                          @RequestParam(required = false) UUID before,
                                          @RequestParam(defaultValue = "50") int limit,
                                          HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(convId, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        if (limit > 100) limit = 100;
        var messages = messageRepository.findByConversationIdOrderByCreatedAtAsc(convId);
        if (before != null) {
            var beforeMsg = messageRepository.findById(before);
            if (beforeMsg.isPresent()) {
                messages = messages.stream()
                        .filter(m -> m.getCreatedAt().isBefore(beforeMsg.get().getCreatedAt()))
                        .toList();
            }
        }
        var list = messages.stream()
                .skip(Math.max(0, messages.size() - limit))
                .limit(limit)
                .map(this::messageToMap)
                .toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @GetMapping("/conversations/{convId}/messages/search")
    @Transactional(readOnly = true)
    public ResponseEntity<?> searchMessages(@PathVariable UUID convId,
                                             @RequestParam("q") String query,
                                             @RequestParam(required = false) String senderName,
                                             @RequestParam(required = false) String fromDate,
                                             @RequestParam(required = false) String toDate,
                                             @RequestParam(required = false) String messageType,
                                             HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        var convOpt = conversationRepository.findById(convId);
        if (convOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Conversation not found."));
        }
        var membership = memberRepository.findByConversationIdAndUserId(convId, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        List<Message> messages;
        if (messageType != null && !messageType.isBlank()) {
            messages = messageRepository.findByConversationIdAndMessageTypeOrderByCreatedAtDesc(convId, messageType);
        } else if (fromDate != null || toDate != null) {
            Instant start = fromDate != null ? Instant.parse(fromDate) : Instant.EPOCH;
            Instant end = toDate != null ? Instant.parse(toDate) : Instant.now();
            messages = messageRepository.findByConversationIdAndCreatedAtBetweenOrderByCreatedAtAsc(convId, start, end);
        } else {
            messages = messageRepository.findByConversationIdOrderByCreatedAtAsc(convId);
        }

        var list = messages.stream()
                .filter(m -> senderName == null || senderName.isBlank()
                        || (m.getSender().getDisplayName() != null && m.getSender().getDisplayName().toLowerCase().contains(senderName.toLowerCase()))
                        || m.getSender().getUsername().toLowerCase().contains(senderName.toLowerCase()))
                .map(this::messageToMap)
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list,
                "message", "Searching by sender, date, and type. Content search requires client-side decryption."));
    }

    @DeleteMapping("/messages/{id}")
    @Transactional
    public ResponseEntity<?> deleteMessage(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = messageRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Message not found."));
        }

        var message = opt.get();
        boolean isSender = message.getSender().getId().equals(userOpt.get().getId());
        boolean isGroup = message.getConversation().isGroup();

        if (!isSender) {
            if (isGroup && permissionService.checkPermission(userOpt.get().getId(), message.getConversation().getId(), Permission.WRITE)) {

            } else {
                return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
            }
        }

        message.setDeletedAt(Instant.now());
        messageRepository.save(message);

        auditService.log(userOpt.get().getId(), "DELETE_MESSAGE", id, "Message",
                "{\"conversationId\":\"" + message.getConversation().getId() + "\"}");

        return ResponseEntity.ok(Map.of("success", true, "message", "Message deleted.",
                "data", Map.of("id", id, "deletedAt", message.getDeletedAt())));
    }

    @PutMapping("/messages/{id}")
    @Transactional
    public ResponseEntity<?> editMessage(@PathVariable UUID id,
                                          @Valid @RequestBody MessageSendRequest body,
                                          HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = messageRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Message not found."));
        }

        var message = opt.get();
        if (!message.getSender().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }
        if (message.getDeletedAt() != null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Cannot edit deleted message."));
        }

        message.setEncryptedPayload(body.getCiphertext() != null ? body.getCiphertext().getBytes() : message.getEncryptedPayload());
        message.setEncryptedKey(body.getIv() != null ? body.getIv().getBytes() : message.getEncryptedKey());
        message.setEditedAt(Instant.now());
        messageRepository.save(message);

        return ResponseEntity.ok(Map.of("success", true, "data", messageToMap(message)));
    }

    @PostMapping("/messages/{id}/reactions")
    public ResponseEntity<?> addReaction(@PathVariable UUID id,
                                          @RequestBody Map<String, String> body,
                                          HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var msgOpt = messageRepository.findById(id);
        if (msgOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Message not found."));
        }

        String reaction = body.get("reaction");
        if (reaction == null || reaction.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Reaction is required."));
        }

        var existing = reactionRepository.findByMessageIdAndUserId(id, userOpt.get().getId());
        if (!existing.isEmpty()) {
            existing.get(0).setReaction(reaction);
            reactionRepository.save(existing.get(0));
        } else {
            MessageReaction mr = new MessageReaction();
            mr.setMessage(msgOpt.get());
            mr.setUser(userOpt.get());
            mr.setReaction(reaction);
            reactionRepository.save(mr);
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Reaction added."));
    }

    @DeleteMapping("/messages/{id}/reactions")
    public ResponseEntity<?> removeReaction(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var existing = reactionRepository.findByMessageIdAndUserId(id, userOpt.get().getId());
        if (!existing.isEmpty()) {
            reactionRepository.delete(existing.get(0));
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Reaction removed."));
    }

    private Map<String, Object> messageToMap(Message msg) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", msg.getId().toString());
        map.put("conversationId", msg.getConversation().getId().toString());
        map.put("senderId", msg.getSender().getId().toString());
        map.put("senderName", msg.getSender().getDisplayName());
        map.put("ciphertext", new String(msg.getEncryptedPayload()));
        map.put("messageType", msg.getMessageType());
        map.put("replyToMessageId", msg.getReplyToMessage() != null ? msg.getReplyToMessage().getId().toString() : null);
        map.put("threadRootMessageId", msg.getThreadRootMessage() != null ? msg.getThreadRootMessage().getId().toString() : null);
        map.put("createdAt", msg.getCreatedAt().toString());
        map.put("editedAt", msg.getEditedAt() != null ? msg.getEditedAt().toString() : null);
        map.put("isDeleted", msg.getDeletedAt() != null);

        var reactions = reactionRepository.findByMessageId(msg.getId());
        map.put("reactions", reactions.stream().map(r -> {
            Map<String, Object> rm = new LinkedHashMap<>();
            rm.put("userId", r.getUser().getId().toString());
            rm.put("reaction", r.getReaction());
            rm.put("createdAt", r.getCreatedAt().toString());
            return rm;
        }).toList());

        return map;
    }
}