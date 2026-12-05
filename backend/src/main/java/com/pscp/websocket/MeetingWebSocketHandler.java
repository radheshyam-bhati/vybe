package com.pscp.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.entity.Meeting;
import com.pscp.entity.User;
import com.pscp.repository.MeetingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.net.URI;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class MeetingWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(MeetingWebSocketHandler.class);

    private final Map<String, UUID> meetingHosts = new ConcurrentHashMap<>();
    private final Map<String, Set<WebSocketSession>> waitingRooms = new ConcurrentHashMap<>();
    private final Map<String, Set<WebSocketSession>> admittedRooms = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> sessionMeta = new ConcurrentHashMap<>();

    private final ObjectMapper mapper = new ObjectMapper();
    private final MeetingRepository meetingRepository;

    public MeetingWebSocketHandler(MeetingRepository meetingRepository) {
        this.meetingRepository = meetingRepository;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        String meetingId = extractMeetingId(session);
        User user = (User) session.getAttributes().get("user");

        if (meetingId == null || user == null) {
            closeSilently(session, CloseStatus.NOT_ACCEPTABLE);
            return;
        }

        sessionMeta.put(session.getId(), new ConcurrentHashMap<>(Map.of(
            "userId", user.getId(),
            "meetingId", meetingId
        )));

        var meetingOpt = meetingRepository.findById(UUID.fromString(meetingId));
        if (meetingOpt.isEmpty()) {
            closeSilently(session, CloseStatus.NOT_ACCEPTABLE);
            return;
        }

        Meeting meeting = meetingOpt.get();
        boolean isHost = meeting.getCreatorId().equals(user.getId());

        if (isHost) {
            meetingHosts.put(meetingId, user.getId());
            sendMessage(session, Map.of("type", "host.connected", "meetingId", meetingId));
            notifyHostOfWaitingList(meetingId, session);
        } else {
            waitingRooms.computeIfAbsent(meetingId, k -> ConcurrentHashMap.newKeySet()).add(session);
            sendMessage(session, Map.of("type", "waiting", "message", "You are in the waiting room."));
            notifyHost(meetingId, Map.of(
                "type", "waiting.update",
                "participants", getWaitingUserIds(meetingId)
            ));
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        User user = (User) session.getAttributes().get("user");
        if (user == null) return;

        Map<String, Object> meta = sessionMeta.get(session.getId());
        if (meta == null) return;

        String meetingId = (String) meta.get("meetingId");
        if (meetingId == null) return;

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = mapper.readValue(message.getPayload(), Map.class);
            String type = (String) payload.get("type");
            if (type == null) return;

            UUID hostId = meetingHosts.get(meetingId);
            boolean isHost = user.getId().equals(hostId);

            switch (type) {
                case "admit" -> {
                    if (!isHost) return;
                    handleAdmit(meetingId, payload, session);
                }
                case "deny" -> {
                    if (!isHost) return;
                    handleDeny(meetingId, payload);
                }
                case "mute_all" -> {
                    if (!isHost) return;
                    broadcastToAdmitted(meetingId, Map.of("type", "mute_all", "hostId", user.getId().toString()));
                }
                case "lock_meeting" -> {
                    if (!isHost) return;
                    broadcastToAdmitted(meetingId, Map.of("type", "lock_meeting", "hostId", user.getId().toString()));
                }
                case "end_meeting" -> {
                    if (!isHost) return;
                    broadcastToAdmitted(meetingId, Map.of("type", "meeting_ended", "hostId", user.getId().toString()));
                    broadcastToWaiting(meetingId, Map.of("type", "meeting_ended", "hostId", user.getId().toString()));
                }
                default -> log.debug("Unknown meeting WS message type: {}", type);
            }
        } catch (Exception e) {
            log.error("Error handling meeting WS message: {}", e.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Map<String, Object> meta = sessionMeta.remove(session.getId());
        if (meta == null) return;

        String meetingId = (String) meta.get("meetingId");
        if (meetingId == null) return;

        UUID userId = (UUID) meta.get("userId");

        if (userId.equals(meetingHosts.get(meetingId))) {
            meetingHosts.remove(meetingId);
            return;
        }

        Set<WebSocketSession> waiting = waitingRooms.get(meetingId);
        if (waiting != null) {
            waiting.remove(session);
            if (waiting.isEmpty()) waitingRooms.remove(meetingId);
        }

        Set<WebSocketSession> admitted = admittedRooms.get(meetingId);
        if (admitted != null) {
            admitted.remove(session);
            if (admitted.isEmpty()) admittedRooms.remove(meetingId);
        }

        notifyHost(meetingId, Map.of(
            "type", "waiting.update",
            "participants", getWaitingUserIds(meetingId)
        ));
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.error("Meeting WS transport error: {}", exception.getMessage());
        afterConnectionClosed(session, CloseStatus.SERVER_ERROR);
    }

    private void handleAdmit(String meetingId, Map<String, Object> payload, WebSocketSession hostSession) {
        String userIdStr = (String) payload.get("userId");
        if (userIdStr == null) return;

        UUID targetId = UUID.fromString(userIdStr);
        Set<WebSocketSession> waiting = waitingRooms.get(meetingId);
        if (waiting == null) return;

        WebSocketSession targetSession = null;
        for (WebSocketSession ws : waiting) {
            Map<String, Object> m = sessionMeta.get(ws.getId());
            if (m != null && targetId.equals(m.get("userId"))) {
                targetSession = ws;
                break;
            }
        }

        if (targetSession == null) return;

        waiting.remove(targetSession);
        if (waiting.isEmpty()) waitingRooms.remove(meetingId);

        admittedRooms.computeIfAbsent(meetingId, k -> ConcurrentHashMap.newKeySet()).add(targetSession);
        sendMessage(targetSession, Map.of("type", "admitted"));

        notifyHost(meetingId, Map.of(
            "type", "waiting.update",
            "participants", getWaitingUserIds(meetingId)
        ));
    }

    private void handleDeny(String meetingId, Map<String, Object> payload) {
        String userIdStr = (String) payload.get("userId");
        if (userIdStr == null) return;

        UUID targetId = UUID.fromString(userIdStr);
        Set<WebSocketSession> waiting = waitingRooms.get(meetingId);
        if (waiting == null) return;

        WebSocketSession targetSession = null;
        for (WebSocketSession ws : waiting) {
            Map<String, Object> m = sessionMeta.get(ws.getId());
            if (m != null && targetId.equals(m.get("userId"))) {
                targetSession = ws;
                break;
            }
        }

        if (targetSession == null) return;

        waiting.remove(targetSession);
        if (waiting.isEmpty()) waitingRooms.remove(meetingId);

        sendMessage(targetSession, Map.of("type", "denied"));
        closeSilently(targetSession, CloseStatus.NORMAL);

        notifyHost(meetingId, Map.of(
            "type", "waiting.update",
            "participants", getWaitingUserIds(meetingId)
        ));
    }

    private void notifyHost(String meetingId, Map<String, Object> message) {
        UUID hostId = meetingHosts.get(meetingId);
        if (hostId == null) return;

        for (Map.Entry<String, Map<String, Object>> entry : sessionMeta.entrySet()) {
            String sid = entry.getKey();
            Map<String, Object> meta = entry.getValue();
            if (hostId.equals(meta.get("userId")) && meetingId.equals(meta.get("meetingId"))) {
                WebSocketSession hostSession = findSessionById(sid);
                if (hostSession != null) {
                    sendMessage(hostSession, message);
                }
                break;
            }
        }
    }

    private WebSocketSession findSessionById(String sessionId) {
        for (Set<WebSocketSession> sessions : waitingRooms.values()) {
            for (WebSocketSession s : sessions) {
                if (s.getId().equals(sessionId)) return s;
            }
        }
        for (Set<WebSocketSession> sessions : admittedRooms.values()) {
            for (WebSocketSession s : sessions) {
                if (s.getId().equals(sessionId)) return s;
            }
        }
        return null;
    }

    private void notifyHostOfWaitingList(String meetingId, WebSocketSession hostSession) {
        List<String> userIds = getWaitingUserIds(meetingId);
        if (!userIds.isEmpty()) {
            sendMessage(hostSession, Map.of(
                "type", "waiting.update",
                "participants", userIds
            ));
        }
    }

    private List<String> getWaitingUserIds(String meetingId) {
        Set<WebSocketSession> waiting = waitingRooms.get(meetingId);
        if (waiting == null || waiting.isEmpty()) return List.of();

        List<String> userIds = new ArrayList<>();
        for (WebSocketSession ws : waiting) {
            Map<String, Object> meta = sessionMeta.get(ws.getId());
            if (meta != null && meta.get("userId") != null) {
                userIds.add(meta.get("userId").toString());
            }
        }
        return userIds;
    }

    private void broadcastToAdmitted(String meetingId, Map<String, Object> message) {
        Set<WebSocketSession> admitted = admittedRooms.get(meetingId);
        if (admitted == null) return;
        for (WebSocketSession s : admitted) {
            sendMessage(s, message);
        }
    }

    private void broadcastToWaiting(String meetingId, Map<String, Object> message) {
        Set<WebSocketSession> waiting = waitingRooms.get(meetingId);
        if (waiting == null) return;
        for (WebSocketSession s : waiting) {
            sendMessage(s, message);
        }
    }

    private String extractMeetingId(WebSocketSession session) {
        URI uri = session.getUri();
        if (uri == null) return null;
        String path = uri.getPath();
        String[] segments = path.split("/");
        for (int i = 0; i < segments.length; i++) {
            if ("meeting".equals(segments[i]) && i + 1 < segments.length) {
                return segments[i + 1];
            }
        }
        return null;
    }

    private void sendMessage(WebSocketSession session, Map<String, Object> data) {
        if (session == null || !session.isOpen()) return;
        try {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(data)));
        } catch (Exception e) {
            log.error("Failed to send meeting WS message: {}", e.getMessage());
        }
    }

    private void closeSilently(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (Exception ignored) {}
    }
}
