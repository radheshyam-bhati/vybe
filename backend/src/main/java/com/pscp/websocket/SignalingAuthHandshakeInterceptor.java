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
public class SignalingAuthHandshakeInterceptor implements HandshakeInterceptor {

    private static final Logger log = LoggerFactory.getLogger(SignalingAuthHandshakeInterceptor.class);

    private final SessionService sessionService;

    public SignalingAuthHandshakeInterceptor(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Map<String, Object> attributes) {
        String cookieHeader = request.getHeaders().getFirst("Cookie");
        if (cookieHeader == null) {
            log.warn("Signaling handshake rejected: no cookies");
            return false;
        }

        String token = extractCookie(cookieHeader, "__Host-user_session");
        if (token == null || token.isEmpty()) {
            log.warn("Signaling handshake rejected: no session cookie");
            return false;
        }

        try {
            User user = sessionService.validateSession(token).orElse(null);
            if (user == null || !user.isActive() || !user.isEmailVerified()) {
                log.warn("Signaling handshake rejected: invalid user");
                return false;
            }
            attributes.put("user", user);
            return true;
        } catch (Exception e) {
            log.error("Signaling handshake error: {}", e.getMessage());
            return false;
        }
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {}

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
