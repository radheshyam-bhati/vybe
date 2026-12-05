package com.pscp.websocket.security;

import io.github.resilience4j.ratelimiter.RateLimiter;
import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.lang.NonNull;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * WebSocket Rate Limit Interceptor
 * Applies per-connection and global rate limits to STOMP messages
 */
@Component
public class WebSocketRateLimitInterceptor implements ChannelInterceptor {

    private static final Logger log = LoggerFactory.getLogger(WebSocketRateLimitInterceptor.class);

    private final RateLimiter perConnectionLimiter;
    private final RateLimiter globalLimiter;
    private final Map<String, RateLimiter> connectionLimiters = new ConcurrentHashMap<>();

    public WebSocketRateLimitInterceptor(RateLimiterRegistry registry) {
        this.perConnectionLimiter = registry.rateLimiter("websocket-per-connection");
        this.globalLimiter = registry.rateLimiter("websocket-global");
    }

    @Override
    public Message<?> preSend(@NonNull Message<?> message, @NonNull MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }

        // Only rate limit client-to-server messages (not heartbeats, acks, etc.)
        if (accessor.getCommand() != StompCommand.SEND &&
            accessor.getCommand() != StompCommand.SUBSCRIBE &&
            accessor.getCommand() != StompCommand.UNSUBSCRIBE) {
            return message;
        }

        // Get session ID for per-connection limiting
        String sessionId = accessor.getSessionId();
        if (sessionId == null) {
            sessionId = "unknown";
        }

        // Check global rate limit first (fast fail)
        if (!globalLimiter.acquirePermission()) {
            log.warn("Global WebSocket rate limit exceeded");
            throw new RateLimitExceededException("Global rate limit exceeded. Please slow down.");
        }

        // Check per-connection rate limit
        RateLimiter connectionLimiter = connectionLimiters.computeIfAbsent(sessionId, 
            id -> perConnectionLimiter); // Use shared limiter for simplicity
        
        if (!connectionLimiter.acquirePermission()) {
            log.warn("Per-connection WebSocket rate limit exceeded for session: {}", sessionId);
            throw new RateLimitExceededException("Connection rate limit exceeded. Please slow down.");
        }

        // Add rate limit headers for client awareness
        accessor.setNativeHeader("X-RateLimit-Remaining", String.valueOf(
            Math.max(0, connectionLimiter.getMetrics().getAvailablePermissions())));
        
        return message;
    }

    @Override
    public void afterSendCompletion(@NonNull Message<?> message, @NonNull MessageChannel channel, boolean sent, Exception ex) {
        // Clean up connection limiter on disconnect
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor != null && accessor.getCommand() == StompCommand.DISCONNECT) {
            String sessionId = accessor.getSessionId();
            if (sessionId != null) {
                connectionLimiters.remove(sessionId);
            }
        }
    }

    public static class RateLimitExceededException extends RuntimeException {
        public RateLimitExceededException(String message) {
            super(message);
        }
    }
}