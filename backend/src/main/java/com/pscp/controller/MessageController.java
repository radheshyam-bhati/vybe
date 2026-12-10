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
    private final com.pscp.websocket.ChatWebSocketHandler chatWebSocketHandler;

    public MessageController(MessageRepository messageRepository,
                             MessageReactionRepository reactionRepository,
                             ConversationRepository conversationRepository,
                             ConversationMemberRepository memberRepository,
                             PermissionService permissionService,
                             UserSessionExtractor sessionExtractor,
                             UserAuditService auditService,
                             com.pscp.websocket.ChatWebSocketHandler chatWebSocketHandler) {
        this.messageRepository = messageRepository;
        this.reactionRepository = reactionRepository;
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.permissionService = permissionService;
        this.sessionExtractor = sessionExtractor;
        this.auditService = auditService;
        this.chatWebSocketHandler = chatWebSocketHandler;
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

        // Enforce the conversation's disappearing-messages timer: messages
        // older than the configured window are not returned.
        int disappearTimer = conversationRepository.findById(convId)
                .map(c -> c.getDisappearTimer()).orElse(0);
        if (disappearTimer > 0) {
            Instant cutoff = Instant.now().minusSeconds(disappearTimer);
            messages = messages.stream()
                    .filter(m -> m.getCreatedAt() != null && m.getCreatedAt().isAfter(cutoff))
                    .toList();
        }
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

    /**
     * Fetch the messages belonging to a thread rooted at {@code rootId}.
     * Membership is verified against the root message's conversation.
     */
    @GetMapping("/threads/{rootId}")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getThread(@PathVariable UUID rootId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var rootOpt = messageRepository.findById(rootId);
        if (rootOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Thread not found."));
        }
        UUID convId = rootOpt.get().getConversation().getId();
        var membership = memberRepository.findByConversationIdAndUserId(convId, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        var list = messageRepository.findThreadMessages(rootId).stream()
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

        String qLower = query != null && !query.isBlank() ? query.trim().toLowerCase() : null;
        String senderLower = senderName != null && !senderName.isBlank() ? senderName.toLowerCase() : null;

        var list = messages.stream()
                .filter(m -> {
                    boolean senderMatch = senderLower == null
                            || (m.getSender().getDisplayName() != null
                                    && m.getSender().getDisplayName().toLowerCase().contains(senderLower))
                            || m.getSender().getUsername().toLowerCase().contains(senderLower);
                    if (!senderMatch) return false;
                    if (qLower == null) return true;
                    // Message bodies are E2EE-encrypted, so content cannot be
                    // matched server-side. `q` matches sender identity and
                    // message type; clients decrypt results for content search.
                    return (m.getSender().getUsername() != null
                                    && m.getSender().getUsername().toLowerCase().contains(qLower))
                            || (m.getSender().getDisplayName() != null
                                    && m.getSender().getDisplayName().toLowerCase().contains(qLower))
                            || (m.getMessageType() != null
                                    && m.getMessageType().toLowerCase().contains(qLower));
                })
                .map(this::messageToMap)
                .toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list,
                "message", "q matches sender and message type; message content is end-to-end encrypted and must be searched client-side after decryption."));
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

        chatWebSocketHandler.sendToConversation(message.getConversation().getId(), null, Map.of(
                "type", "message.deleted",
                "messageId", id.toString(),
                "conversationId", message.getConversation().getId().toString(),
                "deletedByUserId", userOpt.get().getId().toString(),
                "timestamp", System.currentTimeMillis()
        ));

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

        if (body.getCiphertext() != null) {
            String newPayload;
            if ("encrypted".equals(message.getMessageType())) {
                // Keep the combined ciphertext:iv[:ratchet…] encoding so the
                // history decoder can rebuild the fields the client needs.
                StringBuilder sb = new StringBuilder()
                        .append(body.getCiphertext()).append(':')
                        .append(body.getIv() != null ? body.getIv() : "");
                if (body.getMessageNum() != null) sb.append(':').append(body.getMessageNum());
                if (body.getRatchetKey() != null) sb.append(':').append(body.getRatchetKey());
                if (body.getUsedOpkKeyId() != null) sb.append(':').append(body.getUsedOpkKeyId());
                newPayload = sb.toString();
            } else {
                newPayload = body.getCiphertext();
            }
            message.setEncryptedPayload(newPayload.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        message.setEncryptedKey(body.getIv() != null ? body.getIv().getBytes() : message.getEncryptedKey());
        message.setEditedAt(Instant.now());
        messageRepository.save(message);

        // Propagate the edited ciphertext so peers can re-decrypt in real time.
        var dto = messageToMap(message);
        var evt = new LinkedHashMap<String, Object>();
        evt.put("type", "message.edited");
        evt.put("messageId", id.toString());
        evt.put("conversationId", message.getConversation().getId().toString());
        evt.put("senderId", message.getSender().getId().toString());
        for (String k : new String[]{"ciphertext", "iv", "wrappedKeys", "messageNum", "ratchetKey", "usedOpkKeyId", "content"}) {
            if (dto.containsKey(k)) evt.put(k, dto.get(k));
        }
        evt.put("editedAt", message.getEditedAt().toString());
        evt.put("timestamp", System.currentTimeMillis());
        chatWebSocketHandler.sendToConversation(message.getConversation().getId(), null, evt);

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

        var reactor = userOpt.get();
        UUID convId = msgOpt.get().getConversation().getId();
        if (memberRepository.findByConversationIdAndUserId(convId, reactor.getId()).isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member of this conversation."));
        }

        String reaction = body.get("reaction");
        if (reaction == null || reaction.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Reaction is required."));
        }

        var existing = reactionRepository.findByMessageIdAndUserId(id, reactor.getId());
        if (!existing.isEmpty()) {
            existing.get(0).setReaction(reaction);
            reactionRepository.save(existing.get(0));
        } else {
            MessageReaction mr = new MessageReaction();
            mr.setMessage(msgOpt.get());
            mr.setUser(reactor);
            mr.setReaction(reaction);
            reactionRepository.save(mr);
        }

        chatWebSocketHandler.sendToConversation(convId, null, Map.of(
                "type", "message.reaction",
                "messageId", id.toString(),
                "conversationId", convId.toString(),
                "fromUserId", reactor.getId().toString(),
                "fromName", reactor.getDisplayName(),
                "reaction", reaction,
                "timestamp", System.currentTimeMillis()
        ));

        return ResponseEntity.ok(Map.of("success", true, "message", "Reaction added."));
    }

    @DeleteMapping("/messages/{id}/reactions")
    public ResponseEntity<?> removeReaction(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var msgOpt = messageRepository.findById(id);
        if (msgOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Message not found."));
        }

        var reactor = userOpt.get();
        UUID convId = msgOpt.get().getConversation().getId();
        if (memberRepository.findByConversationIdAndUserId(convId, reactor.getId()).isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member of this conversation."));
        }

        var existing = reactionRepository.findByMessageIdAndUserId(id, reactor.getId());
        if (!existing.isEmpty()) {
            reactionRepository.delete(existing.get(0));
        }

        chatWebSocketHandler.sendToConversation(convId, null, Map.of(
                "type", "message.reaction",
                "messageId", id.toString(),
                "conversationId", convId.toString(),
                "fromUserId", reactor.getId().toString(),
                "fromName", reactor.getDisplayName(),
                "reaction", "",
                "timestamp", System.currentTimeMillis()
        ));

        return ResponseEntity.ok(Map.of("success", true, "message", "Reaction removed."));
    }

    private Map<String, Object> messageToMap(Message msg) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", msg.getId().toString());
        map.put("conversationId", msg.getConversation().getId().toString());
        map.put("senderId", msg.getSender().getId().toString());
        map.put("senderName", msg.getSender().getDisplayName());
        map.put("messageType", msg.getMessageType());
        map.put("replyToMessageId", msg.getReplyToMessage() != null ? msg.getReplyToMessage().getId().toString() : null);
        map.put("threadRootMessageId", msg.getThreadRootMessage() != null ? msg.getThreadRootMessage().getId().toString() : null);
        map.put("createdAt", msg.getCreatedAt().toString());
        map.put("editedAt", msg.getEditedAt() != null ? msg.getEditedAt().toString() : null);
        map.put("isDeleted", msg.getDeletedAt() != null);

        // Decode the stored payload into the fields the E2EE client expects.
        // WS persistence stores: "ciphertext:iv[:wrappedKeys][:messageNum][:ratchetKey][:usedOpkKeyId]"
        // for encrypted messages, a JSON metadata object for files, and raw
        // UTF-8 text for plaintext.
        String raw = new String(msg.getEncryptedPayload(), java.nio.charset.StandardCharsets.UTF_8);
        String type = msg.getMessageType();
        if ("file".equals(type)) {
            map.put("file", true);
            try {
                var node = new com.fasterxml.jackson.databind.ObjectMapper().readTree(raw);
                map.put("fileId", node.path("fileId").asText(null));
                map.put("fileName", node.path("fileName").asText("file"));
                map.put("fileSize", node.path("fileSize").asLong(0));
                map.put("mimeType", node.path("mimeType").asText(null));
                map.put("wrappedKey", node.path("wrappedKey").asText(null));
                map.put("fileIv", node.path("fileIv").asText(null));
            } catch (Exception e) {
                // Legacy "[file]id/name" format
                String ref = raw.startsWith("[file]") ? raw.substring(6) : raw;
                String[] parts = ref.split("/", 2);
                map.put("fileId", parts.length > 0 ? parts[0] : null);
                map.put("fileName", parts.length > 1 ? parts[1] : "file");
            }
        } else if ("encrypted".equals(type) && raw.contains(":")) {
            String[] parts = raw.split(":", -1);
            map.put("ciphertext", parts[0]);
            map.put("iv", parts.length > 1 ? parts[1] : null);
            int idx = 2;
            if (parts.length > idx && !parts[idx].isEmpty() && !isInteger(parts[idx])) {
                map.put("wrappedKeys", parts[idx]);
                idx++;
            }
            if (parts.length > idx && !parts[idx].isEmpty()) {
                try { map.put("messageNum", Integer.valueOf(parts[idx])); } catch (NumberFormatException ignored) {}
            }
            if (parts.length > idx + 1 && !parts[idx + 1].isEmpty()) map.put("ratchetKey", parts[idx + 1]);
            if (parts.length > idx + 2 && !parts[idx + 2].isEmpty()) {
                try { map.put("usedOpkKeyId", Integer.valueOf(parts[idx + 2])); } catch (NumberFormatException ignored) {}
            }
        } else if (!"text".equals(type) || looksLikeCiphertext(raw)) {
            // Legacy REST-stored ciphertext (MessageSendRequest.ciphertext bytes)
            map.put("ciphertext", raw);
        } else {
            map.put("content", raw);
        }

        var reactions = reactionRepository.findByMessageId(msg.getId());
        map.put("reactions", reactions.stream().map(r -> {
            Map<String, Object> rm = new LinkedHashMap<>();
            rm.put("userId", r.getUser().getId().toString());
            rm.put("reaction", r.getReaction());
            rm.put("userName", r.getUser().getDisplayName());
            rm.put("createdAt", r.getCreatedAt().toString());
            return rm;
        }).toList());

        return map;
    }

    private static boolean isInteger(String s) {
        if (s == null || s.isEmpty()) return false;
        for (int i = 0; i < s.length(); i++) {
            if (!Character.isDigit(s.charAt(i))) return false;
        }
        return true;
    }

    /** Heuristic: legacy REST messages stored raw base64 ciphertext as "text". */
    private static boolean looksLikeCiphertext(String raw) {
        if (raw == null || raw.length() < 40) return false;
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            boolean ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')
                    || (c >= '0' && c <= '9') || c == '+' || c == '/' || c == '=' || c == ':';
            if (!ok) return false;
        }
        return true;
    }
}