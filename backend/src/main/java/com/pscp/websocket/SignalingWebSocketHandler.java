package com.pscp.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.entity.User;
import com.pscp.remotecontrol.RemoteControlAuditService;
import com.pscp.remotecontrol.RemoteControlSessionManager;
import com.pscp.remotecontrol.RemoteControlState.EndReason;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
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
    private RemoteControlSessionManager rcSessionManager;
    private RemoteControlAuditService rcAuditService;

    public SignalingWebSocketHandler() {}

    @Autowired
    public void setRemoteControlServices(ObjectProvider<RemoteControlSessionManager> rcProvider,
                                         ObjectProvider<RemoteControlAuditService> auditProvider) {
        this.rcSessionManager = rcProvider.getIfAvailable();
        this.rcAuditService = auditProvider.getIfAvailable();
    }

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
                case "screen-share.start":
                    handleScreenShareStart(user, payload, session);
                    break;
                case "screen-share.stop":
                    handleScreenShareStop(user, payload, session);
                    break;
                case "remote-control.request":
                    handleRemoteControlRequest(user, payload, session);
                    break;
                case "remote-control.response":
                case "remote-control.accept":
                case "remote-control.deny":
                    handleRemoteControlResponse(user, payload, type, session);
                    break;
                case "remote-control.heartbeat":
                    handleRemoteControlHeartbeat(user, payload, session);
                    break;
                case "remote-control.token-refresh":
                    handleRemoteControlTokenRefresh(user, payload, session);
                    break;
                case "remote-control.stop":
                case "remote-control.kill-switch":
                    handleRemoteControlStop(user, payload, type, session);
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

            if (rcSessionManager != null) {
                for (var ended : rcSessionManager.handleParticipantDisconnected(userId, remoteIp(session))) {
                    notifyControlEnded(ended);
                }
            }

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

    private void handleScreenShareStart(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) return;
        String callId = str(payload.get("callId"));
        String shareId = str(payload.get("shareId"));
        if (callId == null || shareId == null) return;
        rcSessionManager.startShare(callId, shareId, user.getId(), remoteIp(session));
    }

    private void handleScreenShareStop(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) return;
        String callId = str(payload.get("callId"));
        String shareId = str(payload.get("shareId"));
        if (callId == null) return;
        rcSessionManager.stopShare(callId, shareId, user.getId(), remoteIp(session))
                .ifPresent(this::notifyControlEnded);
    }

    private void handleRemoteControlRequest(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) {
            handlePeerSignaling(user, payload, session);
            return;
        }
        String callId = str(payload.get("callId"));
        String shareId = str(payload.get("shareId"));
        String mode = str(payload.get("mode"));
        if (callId == null || shareId == null) {
            sendError(session, "Active screen shareId and callId are required.");
            return;
        }
        try {
            var rc = rcSessionManager.requestControl(callId, shareId, user.getId(), mode, remoteIp(session));
            // Forward verified identity & session metadata to host ONLY
            Map<String, Object> toHost = new LinkedHashMap<>();
            toHost.put("type", "remote-control.request");
            toHost.put("sessionId", rc.sessionId);
            toHost.put("callId", rc.callId);
            toHost.put("shareId", rc.shareId);
            toHost.put("mode", rc.mode);
            toHost.put("fromUserId", user.getId().toString());
            toHost.put("fromName", user.getDisplayName());
            toHost.put("fromAvatarUrl", user.getAvatarUrl() != null ? user.getAvatarUrl() : "");
            toHost.put("expiresAt", rc.requestExpiresAt.toString());
            sendToUser(rc.hostId, toHost);

            sendToUser(user.getId(), Map.of(
                    "type", "remote-control.pending",
                    "sessionId", rc.sessionId,
                    "callId", rc.callId,
                    "shareId", rc.shareId,
                    "expiresAt", rc.requestExpiresAt.toString()
            ));
        } catch (RuntimeException e) {
            sendError(session, e.getMessage());
        }
    }

    private void handleRemoteControlResponse(User user, Map<String, Object> payload, String type, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) {
            handlePeerSignaling(user, payload, session);
            return;
        }
        String sessionId = str(payload.get("sessionId"));
        String shareId = str(payload.get("shareId"));
        boolean allow = "remote-control.accept".equals(type) || Boolean.TRUE.equals(payload.get("accepted"));
        if (sessionId == null) {
            sendError(session, "sessionId is required.");
            return;
        }
        try {
            var rc = rcSessionManager.respondToRequest(sessionId, user.getId(), allow, shareId, remoteIp(session));
            if (!allow) {
                Map<String, Object> denied = Map.of(
                        "type", "remote-control.response",
                        "sessionId", rc.sessionId,
                        "callId", rc.callId,
                        "shareId", rc.shareId,
                        "accepted", false,
                        "reason", "denied"
                );
                sendToUser(rc.controllerId, denied);
                sendToUser(rc.hostId, denied);
                return;
            }
            // Send signed capability token + ephemeral per-session HMAC key over TLS WSS
            Map<String, Object> granted = new LinkedHashMap<>();
            granted.put("type", "remote-control.response");
            granted.put("sessionId", rc.sessionId);
            granted.put("callId", rc.callId);
            granted.put("shareId", rc.shareId);
            granted.put("accepted", true);
            granted.put("mode", rc.mode);
            granted.put("hostId", rc.hostId.toString());
            granted.put("controllerId", rc.controllerId.toString());
            granted.put("controllerName", userNames.getOrDefault(rc.controllerId, "Participant"));
            granted.put("capabilityToken", rc.latestCapabilityToken);
            granted.put("sessionKeyB64", rc.sessionKeyB64);
            granted.put("grantExpiresAt", rc.grantExpiresAt.toString());
            sendToUser(rc.controllerId, granted);
            sendToUser(rc.hostId, granted);
        } catch (RuntimeException e) {
            sendError(session, e.getMessage());
        }
    }

    private void handleRemoteControlHeartbeat(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) return;
        String sessionId = str(payload.get("sessionId"));
        if (sessionId == null) return;
        try {
            rcSessionManager.recordHeartbeat(sessionId, user.getId(), remoteIp(session));
        } catch (RuntimeException e) {
            sendError(session, e.getMessage());
        }
    }

    private void handleRemoteControlTokenRefresh(User user, Map<String, Object> payload, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) return;
        String sessionId = str(payload.get("sessionId"));
        if (sessionId == null) return;
        try {
            rcSessionManager.refreshCapabilityToken(sessionId, user.getId(), remoteIp(session))
                    .ifPresent(token -> sendToUser(user.getId(), Map.of(
                            "type", "remote-control.token",
                            "sessionId", sessionId,
                            "capabilityToken", token
                    )));
        } catch (RuntimeException e) {
            sendError(session, e.getMessage());
        }
    }

    private void handleRemoteControlStop(User user, Map<String, Object> payload, String type, WebSocketSession session) throws Exception {
        if (rcSessionManager == null) {
            handlePeerSignaling(user, payload, session);
            return;
        }
        String sessionId = str(payload.get("sessionId"));
        if (sessionId == null) return;
        try {
            var opt = rcSessionManager.getSession(sessionId);
            if (opt.isEmpty()) return;
            var rc = opt.get();
            EndReason reason = "remote-control.kill-switch".equals(type)
                    ? EndReason.KILL_SWITCH
                    : rc.hostId.equals(user.getId()) ? EndReason.REVOKED_BY_HOST : EndReason.RELEASED_BY_CONTROLLER;
            rcSessionManager.endSession(sessionId, user.getId(), reason, remoteIp(session));
            notifyControlEnded(rc);
        } catch (RuntimeException e) {
            sendError(session, e.getMessage());
        }
    }

    private void notifyControlEnded(RemoteControlSessionManager.ControlSession rc) {
        Map<String, Object> msg = Map.of(
                "type", "remote-control.ended",
                "sessionId", rc.sessionId,
                "callId", rc.callId,
                "shareId", rc.shareId,
                "reason", rc.endReason != null ? rc.endReason.code() : "ended"
        );
        sendToUser(rc.hostId, msg);
        sendToUser(rc.controllerId, msg);
    }

    private void sendToUser(UUID userId, Map<String, Object> payload) {
        WebSocketSession s = userSessions.get(userId);
        if (s != null && s.isOpen()) {
            try {
                s.sendMessage(new TextMessage(mapper.writeValueAsString(payload)));
            } catch (Exception ignored) {}
        }
    }

    private void sendError(WebSocketSession session, String message) {
        try {
            if (session != null && session.isOpen()) {
                session.sendMessage(new TextMessage(mapper.writeValueAsString(Map.of(
                        "type", "remote-control.error",
                        "message", message != null ? message : "Remote control error"
                ))));
            }
        } catch (Exception ignored) {}
    }

    private static String str(Object o) {
        return o instanceof String s && !s.isBlank() ? s.trim() : null;
    }

    private static String remoteIp(WebSocketSession session) {
        return session != null && session.getRemoteAddress() != null
                ? session.getRemoteAddress().getAddress().getHostAddress()
                : null;
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        UUID userId = sessionUsers.remove(session.getId());
        if (userId != null) userSessions.remove(userId);
    }
}
