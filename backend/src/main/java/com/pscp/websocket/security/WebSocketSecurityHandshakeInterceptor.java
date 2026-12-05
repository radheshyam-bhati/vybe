package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import com.pscp.entity.User;
import com.pscp.service.SessionService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Map;
import java.util.UUID;

@Component
public class WebSocketSecurityHandshakeInterceptor implements HandshakeInterceptor {
    private static final String SESSION_COOKIE = "__Host-user_session";

    private final SessionService sessionService;
    private final WebSocketRateLimiter rateLimiter;
    private final TemporaryBlockManager blockManager;
    private final ConcurrentConnectionTracker connectionTracker;
    private final OriginValidator originValidator;
    private final WebSocketSecurityLogger securityLogger;
    private final WebSocketSecurityMetrics metrics;
    private final WebSocketSecurityProperties properties;

    // Requires a verified email before a WebSocket upgrade is allowed.
    // Default true (production). The test profile disables it so freshly
    // signed-up E2E users can connect the chat socket without a real inbox.
    @Value("${vybe.security.require-email-verified:true}")
    private boolean requireEmailVerified = true;

    public WebSocketSecurityHandshakeInterceptor(SessionService sessionService,
                                                  WebSocketRateLimiter rateLimiter,
                                                  TemporaryBlockManager blockManager,
                                                  ConcurrentConnectionTracker connectionTracker,
                                                  OriginValidator originValidator,
                                                  WebSocketSecurityLogger securityLogger,
                                                  WebSocketSecurityMetrics metrics,
                                                  WebSocketSecurityProperties properties) {
        this.sessionService = sessionService;
        this.rateLimiter = rateLimiter;
        this.blockManager = blockManager;
        this.connectionTracker = connectionTracker;
        this.originValidator = originValidator;
        this.securityLogger = securityLogger;
        this.metrics = metrics;
        this.properties = properties;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Map<String, Object> attributes) {
        metrics.incrementConnectionAttempts();

        String ip = getClientIp(request);
        String path = request.getURI().getPath();

        if (!originValidator.validate(request, ip)) {
            String origin = getHeader(request, "Origin");
            String host = getHeader(request, "Host");
            securityLogger.logOriginViolation(origin, host, ip, path);
            metrics.incrementOriginViolations();
            return false;
        }

        if (blockManager.isBlocked(ip)) {
            securityLogger.logRateLimitViolation("ip:" + ip, "handshake", ip, null, 0, 0);
            metrics.incrementRateLimited();
            return false;
        }

        String rateLimitKey = "handshake:ip:" + ip;
        WebSocketSecurityProperties.Upgrade upgradeCfg = properties.getRateLimit().getUpgrade();
        if (!rateLimiter.tryAcquire(rateLimitKey, upgradeCfg.getMaxAttempts(),
                upgradeCfg.getWindow(), upgradeCfg.getRedisTtl())) {
            securityLogger.logRateLimitViolation(rateLimitKey, "handshake", ip, null, 0, upgradeCfg.getMaxAttempts());
            metrics.incrementRateLimited();
            blockManager.recordFailure(ip);
            return false;
        }

        String cookieHeader = request.getHeaders().getFirst("Cookie");
        String token = extractCookie(cookieHeader, SESSION_COOKIE);

        if (token == null || token.isEmpty()) {
            securityLogger.logInvalidSession(ip, path, "no session cookie");
            metrics.incrementFailedUpgrades();
            blockManager.recordFailure(ip);
            return false;
        }

        User user;
        try {
            user = sessionService.validateSession(token).orElse(null);
        } catch (Exception e) {
            securityLogger.logInvalidSession(ip, path, "validation error: " + e.getMessage());
            metrics.incrementFailedUpgrades();
            blockManager.recordFailure(ip);
            return false;
        }

        if (user == null) {
            securityLogger.logExpiredSession(ip, path);
            metrics.incrementFailedUpgrades();
            blockManager.recordFailure(ip);
            return false;
        }

        if (!user.isActive() || (requireEmailVerified && !user.isEmailVerified())) {
            securityLogger.logUpgradeRejected("user not active or email not verified", ip, path, null);
            metrics.incrementFailedUpgrades();
            blockManager.recordFailure(user.getId(), ip);
            return false;
        }

        String sessionId = java.util.UUID.randomUUID().toString();
        String deviceId = extractCookie(cookieHeader, "device_id");

        if (blockManager.isBlocked(user.getId(), ip)) {
            securityLogger.logRateLimitViolation("user:" + user.getId(), "handshake", ip, user.getId(), 0, 0);
            metrics.incrementRateLimited();
            return false;
        }

        if (!connectionTracker.tryRegister(sessionId, user.getId(), ip, deviceId, path)) {
            metrics.incrementFailedUpgrades();
            return false;
        }

        attributes.put("user", user);
        attributes.put("sessionId", sessionId);
        attributes.put("ip", ip);
        if (deviceId != null) {
            attributes.put("deviceId", deviceId);
        }

        metrics.incrementActiveConnections();
        securityLogger.logUpgradeSuccess(sessionId, user.getId(), ip, path);

        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        if (exception != null) {
            String ip = getClientIp(request);
            String path = request.getURI().getPath();
            securityLogger.logUpgradeRejected(exception.getMessage(), ip, path, null);
            metrics.incrementFailedUpgrades();
        }
    }

    public void onConnectionClosed(String sessionId, UUID userId, String ip, String reason) {
        connectionTracker.unregister(sessionId);
        metrics.decrementActiveConnections();
        securityLogger.logConnectionClosed(sessionId, userId, ip, reason);
    }

    public void onTransportError(String sessionId, UUID userId, String ip, String reason) {
        connectionTracker.unregister(sessionId);
        metrics.decrementActiveConnections();
        securityLogger.logUnexpectedDisconnect(sessionId, userId, ip, reason);
    }

    private String getClientIp(ServerHttpRequest request) {
        java.net.InetSocketAddress addr = request.getRemoteAddress();
        if (addr != null) {
            java.net.InetAddress inet = addr.getAddress();
            if (inet != null) {
                return inet.getHostAddress();
            }
            return addr.getHostString();
        }
        return "unknown";
    }

    private String getHeader(ServerHttpRequest request, String name) {
        var values = request.getHeaders().get(name);
        if (values != null && !values.isEmpty()) {
            return values.get(0);
        }
        return null;
    }

    private String extractCookie(String cookieHeader, String name) {
        if (cookieHeader == null) return null;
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
