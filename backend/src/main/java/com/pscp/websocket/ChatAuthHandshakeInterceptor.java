package com.pscp.websocket;

import com.pscp.entity.User;
import com.pscp.service.SessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Map;

@Component
public class ChatAuthHandshakeInterceptor implements HandshakeInterceptor {

    private static final Logger log = LoggerFactory.getLogger(ChatAuthHandshakeInterceptor.class);
    private static final String SESSION_COOKIE = "__Host-user_session";

    private final SessionService sessionService;

    public ChatAuthHandshakeInterceptor(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Map<String, Object> attributes) {
        // Extract user_session cookie from the request
        String cookieHeader = request.getHeaders().getFirst("Cookie");
        if (cookieHeader == null) {
            log.warn("WebSocket handshake rejected: no cookies");
            return false;
        }

        String token = extractCookie(cookieHeader, SESSION_COOKIE);
        if (token == null || token.isEmpty()) {
            log.warn("WebSocket handshake rejected: no session cookie");
            return false;
        }

        try {
            User user = sessionService.validateSession(token).orElse(null);
            if (user == null) {
                log.warn("WebSocket handshake rejected: invalid session");
                return false;
            }

            if (!user.isActive()) {
                log.warn("WebSocket handshake rejected: user not active");
                return false;
            }

            if (!user.isEmailVerified()) {
                log.warn("WebSocket handshake rejected: email not verified");
                return false;
            }

            attributes.put("user", user);
            log.info("WebSocket authenticated: {} ({})", user.getDisplayName(), user.getId());
            return true;

        } catch (Exception e) {
            log.error("WebSocket handshake error: {}", e.getMessage());
            return false;
        }
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        // Nothing to do after handshake
    }

    private String extractCookie(String cookieHeader, String name) {
        String[] cookies = cookieHeader.split(";");
        for (String cookie : cookies) {
            cookie = cookie.trim();
            if (cookie.startsWith(name + "=")) {
                return cookie.substring((name + "=").length());
            }
        }
        return null;
    }
}
