package com.pscp.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.entity.Message;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.MessageRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.ModerationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

@Component
public class ChatWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(ChatWebSocketHandler.class);

    private static final long HEARTBEAT_INTERVAL_SECONDS = 30;
    private static final long HEARTBEAT_TIMEOUT_SECONDS = 90;

    // userId → WebSocketSession
    private final Map<UUID, WebSocketSession> userSessions = new ConcurrentHashMap<>();
    // sessionId → userId
    private final Map<String, UUID> sessionUsers = new ConcurrentHashMap<>();
    // sessionId → last message timestamp (for stale connection detection)
    private final Map<String, Instant> lastActivity = new ConcurrentHashMap<>();

    private final ObjectMapper mapper = new ObjectMapper();
    private ScheduledExecutorService heartbeatScheduler;
    private final MessageRepository messageRepository;
    private final UserRepository userRepository;
    private final ConversationMemberRepository memberRepository;
    private final ModerationService moderationService;
    private final com.pscp.repository.ConversationRepository conversationRepository;
    private final com.pscp.repository.MessageReactionRepository reactionRepository;

    public ChatWebSocketHandler(MessageRepository messageRepository,
                                 UserRepository userRepository,
                                 ConversationMemberRepository memberRepository,
                                 ModerationService moderationService,
                                 com.pscp.repository.ConversationRepository conversationRepository,
                                 com.pscp.repository.MessageReactionRepository reactionRepository) {
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
        this.memberRepository = memberRepository;
        this.moderationService = moderationService;
        this.conversationRepository = conversationRepository;
        this.reactionRepository = reactionRepository;
    }

    @PostConstruct
    public void init() {
        this.heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "ws-heartbeat");
            t.setDaemon(true);
            return t;
        });
        heartbeatScheduler.scheduleAtFixedRate(
            this::heartbeatTick,
            HEARTBEAT_INTERVAL_SECONDS,
            HEARTBEAT_INTERVAL_SECONDS,
            TimeUnit.SECONDS
        );
        log.info("WebSocket heartbeat scheduler started (interval={}s, timeout={}s)",
            HEARTBEAT_INTERVAL_SECONDS, HEARTBEAT_TIMEOUT_SECONDS);
    }

    @PreDestroy
    public void shutdown() {
        if (heartbeatScheduler != null) {
            heartbeatScheduler.shutdown();
            try {
                if (!heartbeatScheduler.awaitTermination(5, TimeUnit.SECONDS)) {
                    heartbeatScheduler.shutdownNow();
                }
            } catch (InterruptedException e) {
                heartbeatScheduler.shutdownNow();
                Thread.currentThread().interrupt();
            }
        }
        log.info("WebSocket heartbeat scheduler stopped");
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        User user = (User) session.getAttributes().get("user");
        if (user == null) {
            try { session.close(CloseStatus.NOT_ACCEPTABLE); } catch (Exception ignored) {}
            return;
        }

        // Close any existing session for this user (single session per user)
        WebSocketSession existing = userSessions.get(user.getId());
        if (existing != null && existing.isOpen()) {
            try { existing.close(CloseStatus.NORMAL); } catch (Exception ignored) {}
        }

        userSessions.put(user.getId(), session);
        sessionUsers.put(session.getId(), user.getId());
        lastActivity.put(session.getId(), Instant.now());

        log.info("User connected: {} ({})", user.getDisplayName(), user.getId());

        // Send welcome message with user info
        sendMessage(session, Map.of("type", "connected", "userId", user.getId(), "displayName", user.getDisplayName()));

        // Deliver offline messages
        deliverOfflineMessages(user, session);

        // Broadcast presence
        broadcastPresence();
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        User user = (User) session.getAttributes().get("user");
        if (user == null) return;

        // Update last activity timestamp for heartbeat tracking
        lastActivity.put(session.getId(), Instant.now());

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = mapper.readValue(message.getPayload(), Map.class);
            String type = (String) payload.get("type");

            if (type == null) return;

            switch (type) {
                case "pong" -> {
                    // Client responded to heartbeat — connection is healthy
                    // lastActivity already updated above
                }
                case "message.send" -> handleMessageSend(user, payload);
                case "typing" -> handleTyping(user, payload);
                case "message.read" -> handleReadReceipt(user, payload);
                case "message.reaction" -> handleReaction(user, payload);
                case "message.thread" -> handleThreadMessage(user, payload);
                case "group.key_distribution" -> handleGroupKeyDistribution(user, payload);
                case "friend_request.notify" -> handleFriendRequestNotify(user, payload);
                default -> log.debug("Unknown message type: {}", type);
            }
        } catch (Exception e) {
            log.error("Error handling message from {}: {}", user.getId(), e.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        UUID userId = sessionUsers.remove(session.getId());
        lastActivity.remove(session.getId());
        if (userId != null) {
            userSessions.remove(userId);
            log.info("User disconnected: {} (status: {})", userId, status);
            broadcastPresence();
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        UUID userId = sessionUsers.remove(session.getId());
        lastActivity.remove(session.getId());
        if (userId != null) {
            userSessions.remove(userId);
            broadcastPresence();
        }
        if (exception instanceof java.io.EOFException) {
            log.debug("WebSocket client closed connection (EOF)");
        } else {
            String msg = exception != null
                    ? (exception.getMessage() != null ? exception.getMessage() : exception.getClass().getSimpleName())
                    : "unknown";
            log.warn("WebSocket transport error: {}", msg);
        }
    }

    // ── Message Send (1:1 + Group) ─────────────────────────────────────────

    private void handleMessageSend(User sender, Map<String, Object> payload) {
        UUID conversationId = parseUUID(payload.get("conversationId"));
        if (conversationId != null && moderationService.isMuted(sender.getId(), conversationId)) {
            sendMessage(userSessions.get(sender.getId()), Map.of(
                "type", "error",
                "message", "You are muted in this group. Your message cannot be sent."
            ));
            return;
        }

        String msgType = (String) payload.get("msgType");
        String content = (String) payload.get("content");
        String ciphertext = (String) payload.get("ciphertext");
        String iv = (String) payload.get("iv");
        UUID receiverId = parseUUID(payload.get("receiverId"));

        boolean isFileMessage = "file".equals(msgType);
        boolean isEncrypted = ciphertext != null && iv != null;

        if (!isFileMessage && content == null && !isEncrypted) return;

        Set<UUID> recipients = new LinkedHashSet<>();

        if (conversationId != null) {
            // Check if this is a group conversation
            List<ConversationMember> members = memberRepository.findByConversationId(conversationId);
            if (members.size() > 2) {
                // Group conversation — send to all members except sender
                for (ConversationMember cm : members) {
                    if (!cm.getUser().getId().equals(sender.getId())) {
                        recipients.add(cm.getUser().getId());
                    }
                }
            }
        }

        // If no recipients from group, fall back to single receiver
        if (recipients.isEmpty() && receiverId != null) {
            recipients.add(receiverId);
        }

        // Build the forward payload (shared across all recipients)
        var forward = buildForwardPayload(sender, payload, conversationId);

        // Persist the message so conversation history survives reloads.
        persistMessage(sender, payload, conversationId, msgType, isFileMessage, isEncrypted);

        // Send to each online recipient; store offline for offline ones
        for (UUID recipientId : recipients) {
            WebSocketSession recipientSession = userSessions.get(recipientId);
            if (recipientSession != null && recipientSession.isOpen()) {
                // Send a fresh copy to each online recipient
                sendMessage(recipientSession, new LinkedHashMap<>(forward));
            } else {
                // Store offline message for this recipient
                storeOfflineMessage(sender, recipientId, payload, conversationId);
            }
        }

        // Send delivery confirmation to sender
        var deliveryConfirm = new LinkedHashMap<String, Object>();
        deliveryConfirm.put("type", "message.delivered");
        deliveryConfirm.put("conversationId", conversationId != null ? conversationId.toString() : null);
        deliveryConfirm.put("timestamp", System.currentTimeMillis());
        deliveryConfirm.put("recipientCount", recipients.size());
        sendMessage(userSessions.get(sender.getId()), deliveryConfirm);
    }

    private Map<String, Object> buildForwardPayload(User sender, Map<String, Object> payload, UUID conversationId) {
        String content = (String) payload.get("content");
        String ciphertext = (String) payload.get("ciphertext");
        String iv = (String) payload.get("iv");
        String wrappedKey = (String) payload.get("wrappedKey");
        boolean isFileMessage = "file".equals(payload.get("msgType"));
        boolean isEncrypted = ciphertext != null && iv != null;

        var forward = new LinkedHashMap<String, Object>();
        forward.put("type", "message.receive");
        forward.put("fromUserId", sender.getId().toString());
        forward.put("fromName", sender.getDisplayName());
        forward.put("timestamp", System.currentTimeMillis());
        if (conversationId != null) forward.put("conversationId", conversationId.toString());

        if (isFileMessage) {
            forward.put("msgType", "file");
            forward.put("fileId", payload.get("fileId"));
            forward.put("fileName", payload.get("fileName"));
            forward.put("fileSize", payload.get("fileSize"));
            forward.put("mimeType", payload.get("mimeType"));
            if (wrappedKey != null) forward.put("wrappedKey", wrappedKey);
            if (payload.get("fileIv") != null) forward.put("fileIv", payload.get("fileIv"));
        } else if (isEncrypted) {
            forward.put("ciphertext", ciphertext);
            forward.put("iv", iv);
            // Group E2EE — forward wrapped keys if present
            if (payload.containsKey("wrappedKeys")) {
                forward.put("wrappedKeys", payload.get("wrappedKeys"));
            }
            // Double Ratchet metadata — required for the receiver to derive the
            // X3DH session on the first message and keep chain keys in sync.
            if (payload.get("messageNum") != null) forward.put("messageNum", payload.get("messageNum"));
            if (payload.get("ratchetKey") != null) forward.put("ratchetKey", payload.get("ratchetKey"));
            if (payload.get("usedOpkKeyId") != null) forward.put("usedOpkKeyId", payload.get("usedOpkKeyId"));
        } else {
            forward.put("content", content != null ? content : "");
        }

        return forward;
    }

    // ── Typing (1:1 + Group) ───────────────────────────────────────────────

    private void handleTyping(User sender, Map<String, Object> payload) {
        UUID receiverId = parseUUID(payload.get("receiverId"));
        UUID conversationId = parseUUID(payload.get("conversationId"));
        boolean isTyping = Boolean.TRUE.equals(payload.get("isTyping"));

        Set<UUID> recipients = new LinkedHashSet<>();

        if (conversationId != null) {
            // Group typing — send to all group members except sender
            List<ConversationMember> members = memberRepository.findByConversationId(conversationId);
            for (ConversationMember cm : members) {
                if (!cm.getUser().getId().equals(sender.getId())) {
                    recipients.add(cm.getUser().getId());
                }
            }
        } else if (receiverId != null) {
            recipients.add(receiverId);
        }

        var typingMsg = new LinkedHashMap<String, Object>();
        typingMsg.put("type", "typing");
        typingMsg.put("fromUserId", sender.getId().toString());
        typingMsg.put("fromName", sender.getDisplayName());
        typingMsg.put("isTyping", isTyping);
        if (conversationId != null) typingMsg.put("conversationId", conversationId.toString());

        for (UUID rid : recipients) {
            WebSocketSession recipientSession = userSessions.get(rid);
            if (recipientSession != null && recipientSession.isOpen()) {
                sendMessage(recipientSession, typingMsg);
            }
        }
    }

    // ── Read Receipts ──────────────────────────────────────────────────────

    private void handleReadReceipt(User reader, Map<String, Object> payload) {
        UUID senderId = parseUUID(payload.get("senderId"));
        UUID conversationId = parseUUID(payload.get("conversationId"));

        if (senderId == null) return;

        WebSocketSession senderSession = userSessions.get(senderId);
        if (senderSession != null && senderSession.isOpen()) {
            sendMessage(senderSession, Map.of(
                    "type", "message.read",
                    "readByUserId", reader.getId().toString(),
                    "readByName", reader.getDisplayName(),
                    "conversationId", conversationId != null ? conversationId.toString() : null,
                    "timestamp", System.currentTimeMillis()
            ));
        }
    }

    // ── Reaction ──────────────────────────────────────────────────────────

    private void handleReaction(User user, Map<String, Object> payload) {
        UUID conversationId = parseUUID(payload.get("conversationId"));
        UUID targetMessageId = parseUUID(payload.get("messageId"));
        String reaction = (String) payload.get("reaction");
        if (conversationId == null || targetMessageId == null) return;

        // Persist the reaction so it survives reloads (same rules as the REST endpoint).
        try {
            var existing = reactionRepository.findByMessageIdAndUserId(targetMessageId, user.getId());
            if (reaction == null || reaction.isBlank()) {
                existing.forEach(reactionRepository::delete);
            } else if (!existing.isEmpty()) {
                existing.get(0).setReaction(reaction);
                reactionRepository.save(existing.get(0));
            } else {
                var mr = new com.pscp.entity.MessageReaction();
                mr.setMessageId(targetMessageId);
                mr.setUserId(user.getId());
                mr.setReaction(reaction);
                reactionRepository.save(mr);
            }
        } catch (Exception e) {
            log.warn("Failed to persist reaction on message {}: {}", targetMessageId, e.getMessage());
        }

        var recipients = getGroupRecipients(conversationId, user.getId());
        var forward = new LinkedHashMap<String, Object>();
        forward.put("type", "message.reaction");
        forward.put("fromUserId", user.getId().toString());
        forward.put("fromName", user.getDisplayName());
        forward.put("messageId", targetMessageId.toString());
        forward.put("reaction", reaction);
        forward.put("conversationId", conversationId.toString());
        forward.put("timestamp", System.currentTimeMillis());

        for (UUID rid : recipients) {
            WebSocketSession rs = userSessions.get(rid);
            if (rs != null && rs.isOpen()) sendMessage(rs, forward);
        }
    }

    // ── Thread Message ─────────────────────────────────────────────────

    private void handleThreadMessage(User user, Map<String, Object> payload) {
        UUID conversationId = parseUUID(payload.get("conversationId"));
        UUID threadRootId = parseUUID(payload.get("threadRootId"));
        if (conversationId == null || threadRootId == null) return;

        var recipients = getGroupRecipients(conversationId, user.getId());
        var forward = new LinkedHashMap<String, Object>();
        forward.put("type", "message.thread");
        forward.put("fromUserId", user.getId().toString());
        forward.put("fromName", user.getDisplayName());
        forward.put("threadRootId", threadRootId.toString());
        forward.put("conversationId", conversationId.toString());
        forward.put("ciphertext", payload.get("ciphertext"));
        forward.put("iv", payload.get("iv"));
        forward.put("messageNum", payload.get("messageNum"));
        forward.put("ratchetKey", payload.get("ratchetKey"));
        forward.put("usedOpkKeyId", payload.get("usedOpkKeyId"));
        forward.put("content", payload.get("content"));
        forward.put("timestamp", System.currentTimeMillis());

        // Persist so thread history survives reloads (same path as message.send).
        persistMessage(user, payload, conversationId, null, false,
                payload.get("ciphertext") != null && payload.get("iv") != null);

        for (UUID rid : recipients) {
            WebSocketSession rs = userSessions.get(rid);
            if (rs != null && rs.isOpen()) sendMessage(rs, forward);
        }
    }

    // ── Group Key Distribution ─────────────────────────────────────────

    private void handleGroupKeyDistribution(User user, Map<String, Object> payload) {
        UUID conversationId = parseUUID(payload.get("conversationId"));
        if (conversationId == null) return;

        var recipients = getGroupRecipients(conversationId, user.getId());
        var forward = new LinkedHashMap<String, Object>();
        forward.put("type", "group.key_distribution");
        forward.put("fromUserId", user.getId().toString());
        forward.put("fromName", user.getDisplayName());
        forward.put("conversationId", conversationId.toString());
        forward.put("encryptedSessionKey", payload.get("encryptedSessionKey"));
        forward.put("recipientDeviceId", payload.get("recipientDeviceId"));
        forward.put("timestamp", System.currentTimeMillis());

        for (UUID rid : recipients) {
            WebSocketSession rs = userSessions.get(rid);
            if (rs != null && rs.isOpen()) sendMessage(rs, forward);
        }
    }

    // ── Friend Request Notification ────────────────────────────────────

    private void handleFriendRequestNotify(User user, Map<String, Object> payload) {
        UUID targetUserId = parseUUID(payload.get("targetUserId"));
        if (targetUserId == null) return;

        var forward = new LinkedHashMap<String, Object>();
        forward.put("type", "friend_request.notify");
        forward.put("fromUserId", user.getId().toString());
        forward.put("fromName", user.getDisplayName());
        forward.put("requestId", payload.get("requestId"));
        forward.put("action", payload.get("action"));
        forward.put("timestamp", System.currentTimeMillis());

        WebSocketSession rs = userSessions.get(targetUserId);
        if (rs != null && rs.isOpen()) sendMessage(rs, forward);
    }

    // ── Helpers ────────────────────────────────────────────────────────

    private Set<UUID> getGroupRecipients(UUID conversationId, UUID excludeUserId) {
        var members = memberRepository.findByConversationId(conversationId);
        Set<UUID> result = new LinkedHashSet<>();
        for (ConversationMember cm : members) {
            if (!cm.getUser().getId().equals(excludeUserId)) {
                result.add(cm.getUser().getId());
            }
        }
        return result;
    }

    // ── Message Persistence ────────────────────────────────────────────────

    /**
     * Persist a WebSocket message into the conversation history. Uses the same
     * combined-payload encoding as offline storage so messageToMap can decode
     * it back into ciphertext/iv/ratchet fields for the E2EE client.
     */
    private void persistMessage(User sender, Map<String, Object> payload, UUID conversationId,
                                String msgType, boolean isFileMessage, boolean isEncrypted) {
        if (conversationId == null) return;
        try {
            var convOpt = conversationRepository.findById(conversationId);
            if (convOpt.isEmpty()) return;

            Message msg = new Message();
            msg.setConversation(convOpt.get());
            msg.setSender(sender);

            String type;
            byte[] stored;
            if (isFileMessage) {
                // JSON metadata keeps fileId/wrappedKey/fileIv intact for history.
                try {
                    Map<String, Object> meta = new LinkedHashMap<>();
                    meta.put("fileId", payload.get("fileId"));
                    meta.put("fileName", payload.get("fileName"));
                    meta.put("fileSize", payload.get("fileSize"));
                    meta.put("mimeType", payload.get("mimeType"));
                    meta.put("wrappedKey", payload.get("wrappedKey"));
                    meta.put("fileIv", payload.get("fileIv"));
                    stored = mapper.writeValueAsBytes(meta);
                } catch (Exception e) {
                    stored = ("[file]" + payload.getOrDefault("fileId", "") + "/"
                            + payload.getOrDefault("fileName", "file")).getBytes(StandardCharsets.UTF_8);
                }
                type = "file";
            } else if (isEncrypted) {
                // ciphertext:iv[:wrappedKeys][:messageNum][:ratchetKey][:usedOpkKeyId]
                StringBuilder combined = new StringBuilder()
                        .append(payload.get("ciphertext")).append(':').append(payload.get("iv"));
                if (payload.get("wrappedKeys") != null) combined.append(':').append(payload.get("wrappedKeys"));
                if (payload.get("messageNum") != null) combined.append(':').append(payload.get("messageNum"));
                if (payload.get("ratchetKey") != null) combined.append(':').append(payload.get("ratchetKey"));
                if (payload.get("usedOpkKeyId") != null) combined.append(':').append(payload.get("usedOpkKeyId"));
                stored = combined.toString().getBytes(StandardCharsets.UTF_8);
                type = "encrypted";
            } else {
                String content = (String) payload.get("content");
                stored = content != null ? content.getBytes(StandardCharsets.UTF_8) : new byte[0];
                type = "text";
            }

            msg.setEncryptedPayload(stored);
            msg.setMessageType(type);

            UUID replyToId = parseUUID(payload.get("replyToMessageId"));
            if (replyToId != null) {
                messageRepository.findById(replyToId).ifPresent(msg::setReplyToMessage);
            }
            UUID threadRootId = parseUUID(payload.get("threadRootId"));
            if (threadRootId != null) {
                messageRepository.findById(threadRootId).ifPresent(msg::setThreadRootMessage);
            }

            messageRepository.save(msg);
        } catch (Exception e) {
            log.warn("Failed to persist WS message for conversation {}: {}", conversationId, e.getMessage());
        }
    }

    // ── Offline Messages ───────────────────────────────────────────────────

    private void storeOfflineMessage(User sender, UUID receiverId, Map<String, Object> payload, UUID conversationId) {
        final Conversation conv;
        if (conversationId != null) {
            conv = new Conversation();
            conv.setId(conversationId);
        } else {
            conv = null;
        }

        String ciphertext = (String) payload.get("ciphertext");
        String iv = (String) payload.get("iv");
        String content = (String) payload.get("content");
        String msgType = (String) payload.get("msgType");
        boolean isEncrypted = ciphertext != null && iv != null;
        boolean isFileMessage = "file".equals(msgType);

        byte[] encryptedPayload;
        String messageType;
        String wrappedKeys = (String) payload.get("wrappedKeys");

        if (isFileMessage) {
            String storedRef = "[file]" + payload.getOrDefault("fileId", "") + "/" + payload.getOrDefault("fileName", "file");
            encryptedPayload = storedRef.getBytes(StandardCharsets.UTF_8);
            messageType = "file";
        } else if (isEncrypted) {
            // Include Double Ratchet metadata so an offline receiver can still
            // derive the X3DH session when the message is delivered later.
            // Format: ciphertext:iv[:wrappedKeys][:messageNum][:ratchetKey][:usedOpkKeyId]
            // Note: ciphertext/iv/wrappedKeys/ratchetKey are base64 (no ':'),
            // messageNum/usedOpkKeyId are integers.
            String combined = ciphertext + ":" + iv;
            if (wrappedKeys != null && conversationId != null) {
                combined += ":" + wrappedKeys;
            }
            if (payload.get("messageNum") != null) combined += ":" + payload.get("messageNum");
            if (payload.get("ratchetKey") != null) combined += ":" + payload.get("ratchetKey");
            if (payload.get("usedOpkKeyId") != null) combined += ":" + payload.get("usedOpkKeyId");
            encryptedPayload = combined.getBytes(StandardCharsets.UTF_8);
            messageType = "encrypted";
        } else {
            encryptedPayload = content != null ? content.getBytes(StandardCharsets.UTF_8) : new byte[0];
            messageType = "text";
        }

        userRepository.findById(receiverId).ifPresent(receiver -> {
            Message msg = new Message();
            if (conv != null) msg.setConversation(conv);
            msg.setSender(sender);
            msg.setEncryptedPayload(encryptedPayload);
            msg.setMessageType(messageType);
            messageRepository.save(msg);
            log.debug("Offline message stored for user: {}", receiverId);
        });
    }

    private void deliverOfflineMessages(User user, WebSocketSession session) {
        var offlineMessages = messageRepository.findBySenderId(user.getId());
        if (offlineMessages.isEmpty()) return;

        log.info("Delivering {} offline messages to {}", offlineMessages.size(), user.getDisplayName());

        for (Message msg : offlineMessages) {
            String raw = new String(msg.getEncryptedPayload(), StandardCharsets.UTF_8);
            boolean isEncrypted = "encrypted".equals(msg.getMessageType());
            boolean isFile = "file".equals(msg.getMessageType());

            var deliver = new LinkedHashMap<String, Object>();
            deliver.put("type", "message.receive");
            deliver.put("fromUserId", msg.getSender().getId().toString());
            deliver.put("fromName", msg.getSender().getDisplayName());
            deliver.put("timestamp", msg.getCreatedAt().toEpochMilli());
            deliver.put("conversationId", msg.getConversation() != null ? msg.getConversation().getId().toString() : null);
            deliver.put("offline", true);

            if (isFile) {
                deliver.put("msgType", "file");
                String ref = raw;
                if (ref.startsWith("[file]")) ref = ref.substring(6);
                String[] parts = ref.split("/", 2);
                deliver.put("fileId", parts.length > 0 ? parts[0] : "");
                deliver.put("fileName", parts.length > 1 ? parts[1] : "file");
            } else if (isEncrypted && raw.contains(":")) {
                String[] parts = raw.split(":", -1);
                // parts[0]=ciphertext, parts[1]=iv, then optional:
                //   [wrappedKeys] messageNum ratchetKey usedOpkKeyId
                // wrappedKeys (group E2EE) is base64 (non-numeric), while
                // messageNum is an integer — use that to disambiguate.
                deliver.put("ciphertext", parts[0]);
                deliver.put("iv", parts[1]);
                int idx = 2;
                if (parts.length > idx && !parts[idx].isEmpty() && !isInteger(parts[idx])) {
                    deliver.put("wrappedKeys", parts[idx]);
                    idx++;
                }
                if (parts.length > idx && !parts[idx].isEmpty()) deliver.put("messageNum", Integer.valueOf(parts[idx]));
                if (parts.length > idx + 1 && !parts[idx + 1].isEmpty()) deliver.put("ratchetKey", parts[idx + 1]);
                if (parts.length > idx + 2 && !parts[idx + 2].isEmpty()) deliver.put("usedOpkKeyId", Integer.valueOf(parts[idx + 2]));
            } else {
                deliver.put("content", raw);
            }

            sendMessage(session, deliver);
            messageRepository.delete(msg);
        }
    }

    // ── Presence ───────────────────────────────────────────────────────────

    @SuppressWarnings("null")
    private void broadcastPresence() {
        List<String> onlineIds = userSessions.keySet().stream()
                .map(UUID::toString)
                .toList();
        for (Map.Entry<UUID, WebSocketSession> entry : userSessions.entrySet()) {
            sendMessage(entry.getValue(), Map.of(
                    "type", "presence",
                    "onlineUsers", onlineIds
            ));
        }
    }

    // ── Heartbeat ─────────────────────────────────────────────────────────

    /**
     * Periodic heartbeat task. Sends a ping to each connected client and
     * closes stale connections that haven't responded within the timeout.
     */
    private void heartbeatTick() {
        Instant now = Instant.now();
        Instant timeoutThreshold = now.minusSeconds(HEARTBEAT_TIMEOUT_SECONDS);

        List<UUID> staleUsers = new ArrayList<>();

        for (Map.Entry<UUID, WebSocketSession> entry : userSessions.entrySet()) {
            WebSocketSession session = entry.getValue();
            if (!session.isOpen()) {
                staleUsers.add(entry.getKey());
                continue;
            }

            // Check if connection is stale (no activity within timeout)
            Instant lastAct = lastActivity.get(session.getId());
            if (lastAct != null && lastAct.isBefore(timeoutThreshold)) {
                log.warn("Closing stale WebSocket connection for user {} (no activity since {})",
                    entry.getKey(), lastAct);
                staleUsers.add(entry.getKey());
                try {
                    session.close(CloseStatus.SESSION_NOT_RELIABLE);
                } catch (Exception ignored) {}
                continue;
            }

            // Send heartbeat ping
            sendMessage(session, Map.of("type", "ping", "timestamp", System.currentTimeMillis()));
        }

        // Clean up stale sessions
        for (UUID userId : staleUsers) {
            WebSocketSession session = userSessions.remove(userId);
            if (session != null) {
                sessionUsers.remove(session.getId());
                lastActivity.remove(session.getId());
            }
        }

        if (!staleUsers.isEmpty()) {
            broadcastPresence();
        }
    }

    /**
     * Push an event to a specific user's chat socket if they are online.
     * Used by the call/meeting flow to deliver {@code call.incoming} and
     * {@code call.ended} notifications without coupling to the socket map.
     */
    public void sendToUser(UUID userId, Map<String, Object> payload) {
        WebSocketSession session = userSessions.get(userId);
        if (session != null && session.isOpen()) {
            sendMessage(session, payload);
        }
    }

    public boolean isUserOnline(UUID userId) {
        WebSocketSession session = userSessions.get(userId);
        return session != null && session.isOpen();
    }

    public boolean isAnyOtherMemberOnline(UUID conversationId, UUID excludeUserId) {
        for (ConversationMember cm : memberRepository.findByConversationId(conversationId)) {
            if (!cm.getUser().getId().equals(excludeUserId) && isUserOnline(cm.getUser().getId())) {
                return true;
            }
        }
        return false;
    }

    /**
     * Deliver an event to every member of a conversation except the caller.
     * Used to ring all participants when a call is invited.
     */
    public void sendToConversation(UUID conversationId, UUID excludeUserId, Map<String, Object> payload) {
        for (ConversationMember cm : memberRepository.findByConversationId(conversationId)) {
            if (!cm.getUser().getId().equals(excludeUserId)) {
                sendToUser(cm.getUser().getId(), payload);
            }
        }
    }

    // ── Utilities ──────────────────────────────────────────────────────────

    private boolean isInteger(String s) {
        try {
            Integer.parseInt(s);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private void sendMessage(WebSocketSession session, Map<String, Object> data) {
        if (session == null || !session.isOpen()) return;
        try {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(data)));
        } catch (Exception e) {
            log.error("Failed to send message: {}", e.getMessage());
        }
    }

    private UUID parseUUID(Object value) {
        if (value instanceof String s) {
            try { return UUID.fromString(s); } catch (IllegalArgumentException e) { return null; }
        }
        return null;
    }
}
