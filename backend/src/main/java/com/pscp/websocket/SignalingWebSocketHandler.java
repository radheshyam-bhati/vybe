package com.pscp.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.entity.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class SignalingWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(SignalingWebSocketHandler.class);

    private final Map<UUID, WebSocketSession> userSessions = new ConcurrentHashMap<>();
    private final Map<String, UUID> sessionUsers = new ConcurrentHashMap<>();
    private final Map<UUID, String> userNames = new ConcurrentHashMap<>();
    private final Map<String, Set<UUID>> callParticipants = new ConcurrentHashMap<>();
    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        User user = (User) session.getAttributes().get("user");
        if (user == null) {
            try { session.close(CloseStatus.NOT_ACCEPTABLE); } catch (Exception ignored) {}
            return;
        }
        userSessions.put(user.getId(), session);
        sessionUsers.put(session.getId(), user.getId());
        userNames.put(user.getId(), user.getDisplayName() != null ? user.getDisplayName() : user.getUsername());
        log.info("Signaling connected: {} ({})", user.getDisplayName(), user.getId());
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        User user = (User) session.getAttributes().get("user");
        if (user == null) return;

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = mapper.readValue(message.getPayload(), Map.class);
            String type = (String) payload.get("type");

            if (type == null) return;

            switch (type) {
                case "group.offer":
                case "group.answer":
                case "group.ice-candidate":
                    handleGroupSignaling(user, payload, type);
                    break;
                case "group.join":
                    handleGroupJoin(user, payload);
                    break;
                case "group.leave":
                    handleGroupLeave(user, payload);
                    break;
                case "call.rejoin":
                    handleCallRejoin(user, payload, session);
                    break;
                case "remote-control.request":
                case "remote-control.accept":
                case "remote-control.deny":
                case "remote-control.stop":
                    handlePeerSignaling(user, payload, session);
                    break;
                default:
                    handlePeerSignaling(user, payload, session);
                    break;
            }

        } catch (Exception e) {
            log.error("Signaling error: {}", e.getMessage());
        }
    }

    private void handlePeerSignaling(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        String targetUserId = (String) payload.get("targetUserId");
        if (targetUserId == null) return;

        UUID targetId = UUID.fromString(targetUserId);
        WebSocketSession targetSession = userSessions.get(targetId);

        if (targetSession == null || !targetSession.isOpen()) {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(Map.of(
                    "type", "error",
                    "message", "User is not available for calls"
            ))));
            return;
        }

        Map<String, Object> forwarded = new LinkedHashMap<>(payload);
        forwarded.put("fromUserId", user.getId().toString());
        forwarded.put("fromName", user.getDisplayName());
        targetSession.sendMessage(new TextMessage(mapper.writeValueAsString(forwarded)));
    }

    @SuppressWarnings("unchecked")
    private void handleGroupSignaling(User user, Map<String, Object> payload, String type) throws Exception {
        List<String> targetUserIds = (List<String>) payload.get("targetUserIds");
        if (targetUserIds == null || targetUserIds.isEmpty()) return;

        Map<String, Object> forwarded = new LinkedHashMap<>(payload);
        forwarded.put("fromUserId", user.getId().toString());
        forwarded.put("fromName", user.getDisplayName());

        for (String tid : targetUserIds) {
            UUID targetId = UUID.fromString(tid);
            WebSocketSession targetSession = userSessions.get(targetId);
            if (targetSession != null && targetSession.isOpen()) {
                targetSession.sendMessage(new TextMessage(mapper.writeValueAsString(forwarded)));
            }
        }
    }

    private void handleGroupJoin(User user, Map<String, Object> payload) throws Exception {
        String callId = (String) payload.get("groupCallId");
        if (callId == null) return;

        Set<UUID> roomSet = callParticipants.computeIfAbsent(callId, k -> ConcurrentHashMap.newKeySet());
        roomSet.add(user.getId());

        Map<String, Object> joinMsg = Map.of(
                "type", "group.join",
                "groupCallId", callId,
                "fromUserId", user.getId().toString(),
                "fromName", user.getDisplayName() != null ? user.getDisplayName() : user.getUsername()
        );

        List<Map<String, String>> existingPeers = new ArrayList<>();
        for (UUID pid : roomSet) {
            if (!pid.equals(user.getId())) {
                WebSocketSession ps = userSessions.get(pid);
                if (ps != null && ps.isOpen()) {
                    ps.sendMessage(new TextMessage(mapper.writeValueAsString(joinMsg)));
                    existingPeers.add(Map.of(
                            "userId", pid.toString(),
                            "name", userNames.getOrDefault(pid, "Participant")
                    ));
                }
            }
        }

        WebSocketSession selfSession = userSessions.get(user.getId());
        if (selfSession != null && selfSession.isOpen()) {
            selfSession.sendMessage(new TextMessage(mapper.writeValueAsString(Map.of(
                    "type", "group.peers",
                    "groupCallId", callId,
                    "peers", existingPeers
            ))));
        }
    }

    private void handleGroupLeave(User user, Map<String, Object> payload) throws Exception {
        String callId = (String) payload.get("groupCallId");
        if (callId == null) return;

        Set<UUID> participants = callParticipants.get(callId);
        if (participants != null) {
            participants.remove(user.getId());
            if (participants.isEmpty()) {
                callParticipants.remove(callId);
            }
        }

        Map<String, Object> leaveMsg = Map.of(
                "type", "group.leave",
                "groupCallId", callId,
                "fromUserId", user.getId().toString()
        );

        if (participants != null) {
            for (UUID pid : participants) {
                WebSocketSession ps = userSessions.get(pid);
                if (ps != null && ps.isOpen()) {
                    ps.sendMessage(new TextMessage(mapper.writeValueAsString(leaveMsg)));
                }
            }
        }
    }

    private void handleCallRejoin(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        String callId = (String) payload.get("conversationId");
        if (callId == null) return;

        Set<UUID> participants = callParticipants.get(callId);
        if (participants == null) {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(Map.of(
                    "type", "error",
                    "message", "Call no longer active"
            ))));
            return;
        }

        List<Map<String, String>> participantList = new ArrayList<>();
        for (UUID pid : participants) {
            participantList.add(Map.of("userId", pid.toString()));
        }

        Map<String, Object> stateMsg = new LinkedHashMap<>();
        stateMsg.put("type", "call.state");
        stateMsg.put("participants", participantList);
        session.sendMessage(new TextMessage(mapper.writeValueAsString(stateMsg)));
    }

    @Override
    @SuppressWarnings("null")
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        UUID userId = sessionUsers.remove(session.getId());
        if (userId != null) {
            userSessions.remove(userId);
            log.info("Signaling disconnected: {} (status: {})", userId, status);

            for (Map.Entry<String, Set<UUID>> entry : callParticipants.entrySet()) {
                entry.getValue().remove(userId);
            }
            callParticipants.values().removeIf(Set::isEmpty);

            userSessions.forEach((id, s) -> {
                try {
                    if (s.isOpen()) {
                        s.sendMessage(new TextMessage(mapper.writeValueAsString(Map.of(
                                "type", "peerLeft",
                                "userId", userId.toString()
                        ))));
                    }
                } catch (Exception ignored) {}
            });
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        UUID userId = sessionUsers.remove(session.getId());
        if (userId != null) userSessions.remove(userId);
    }
}
