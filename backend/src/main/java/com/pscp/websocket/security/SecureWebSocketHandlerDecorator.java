package com.pscp.websocket.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.entity.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.WebSocketHandlerDecorator;

import java.util.Map;
import java.util.UUID;

public class SecureWebSocketHandlerDecorator extends WebSocketHandlerDecorator {

    private static final Logger log = LoggerFactory.getLogger(SecureWebSocketHandlerDecorator.class);

    private final WebSocketMessageRateLimiter messageRateLimiter;
    private final WebSocketSecurityHandshakeInterceptor securityInterceptor;
    private final WebSocketSecurityLogger securityLogger;
    private final WebSocketSecurityMetrics metrics;
    private final ObjectMapper mapper;

    public SecureWebSocketHandlerDecorator(WebSocketHandler delegate,
                                           WebSocketMessageRateLimiter messageRateLimiter,
                                           WebSocketSecurityHandshakeInterceptor securityInterceptor,
                                           WebSocketSecurityLogger securityLogger,
                                           WebSocketSecurityMetrics metrics) {
        super(delegate);
        this.messageRateLimiter = messageRateLimiter;
        this.securityInterceptor = securityInterceptor;
        this.securityLogger = securityLogger;
        this.metrics = metrics;
        this.mapper = new ObjectMapper();
    }

    @Override
    public void handleMessage(WebSocketSession session, WebSocketMessage<?> message) throws Exception {
        if (message instanceof TextMessage textMessage) {
            User user = (User) session.getAttributes().get("user");
            if (user != null) {
                String sessionId = getAttr(session, "sessionId");
                String ip = getAttr(session, "ip");

                try {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> payload = mapper.readValue(textMessage.getPayload(), Map.class);
                    String type = (String) payload.get("type");

                    if (type != null && !"ping".equals(type) && !"pong".equals(type)) {
                        if (!messageRateLimiter.allowMessage(user.getId(), type, sessionId)) {
                            securityLogger.logMessageFlood(sessionId, user.getId(), type, ip);
                            metrics.incrementMessageFlood();
                            session.sendMessage(new TextMessage(
                                mapper.writeValueAsString(Map.of(
                                    "type", "error",
                                    "message", "Message rate limit exceeded"
                                ))
                            ));
                            return;
                        }
                    }
                } catch (Exception e) {
                    log.error("Error in secure message handler: {}", e.getMessage());
                }
            }
        }

        super.handleMessage(session, message);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        try {
            String sessionId = getAttr(session, "sessionId");
            User user = (User) session.getAttributes().get("user");
            String ip = getAttr(session, "ip");

            if (sessionId != null) {
                UUID userId = user != null ? user.getId() : null;
                securityInterceptor.onConnectionClosed(sessionId, userId, ip, status.toString());
            }
        } catch (Exception e) {
            log.error("Error in afterConnectionClosed: {}", e.getMessage());
        }

        try {
            super.afterConnectionClosed(session, status);
        } catch (Exception e) {
            log.error("Error in delegate afterConnectionClosed: {}", e.getMessage());
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        try {
            String sessionId = getAttr(session, "sessionId");
            User user = (User) session.getAttributes().get("user");
            String ip = getAttr(session, "ip");

            if (sessionId != null) {
                UUID userId = user != null ? user.getId() : null;
                String msg = exception != null
                        ? (exception.getMessage() != null ? exception.getMessage() : exception.getClass().getSimpleName())
                        : "unknown";
                securityInterceptor.onTransportError(sessionId, userId, ip, msg);
            }
        } catch (Exception e) {
            log.error("Error in handleTransportError: {}", e.getMessage());
        }

        try {
            super.handleTransportError(session, exception);
        } catch (Exception e) {
            log.error("Error in delegate handleTransportError: {}", e.getMessage());
        }
    }

    private String getAttr(WebSocketSession session, String key) {
        Object val = session.getAttributes().get(key);
        return val != null ? val.toString() : null;
    }
}
