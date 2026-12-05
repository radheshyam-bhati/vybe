package com.pscp.config;

import com.pscp.websocket.ChatWebSocketHandler;
import com.pscp.websocket.MeetingWebSocketHandler;
import com.pscp.websocket.SignalingWebSocketHandler;
import com.pscp.websocket.security.SecureWebSocketHandlerDecorator;
import com.pscp.websocket.security.WebSocketMessageRateLimiter;
import com.pscp.websocket.security.WebSocketSecurityHandshakeInterceptor;
import com.pscp.websocket.security.WebSocketSecurityLogger;
import com.pscp.websocket.security.WebSocketSecurityMetrics;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import java.util.List;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private static final Logger log = LoggerFactory.getLogger(WebSocketConfig.class);

    private final ChatWebSocketHandler chatHandler;
    private final SignalingWebSocketHandler signalingHandler;
    private final MeetingWebSocketHandler meetingHandler;
    private final WebSocketSecurityHandshakeInterceptor securityInterceptor;
    private final WebSocketMessageRateLimiter messageRateLimiter;
    private final WebSocketSecurityLogger securityLogger;
    private final WebSocketSecurityMetrics metrics;
    private final CorsProperties corsProperties;

    public WebSocketConfig(ChatWebSocketHandler chatHandler,
                           SignalingWebSocketHandler signalingHandler,
                           MeetingWebSocketHandler meetingHandler,
                           WebSocketSecurityHandshakeInterceptor securityInterceptor,
                           WebSocketMessageRateLimiter messageRateLimiter,
                           WebSocketSecurityLogger securityLogger,
                           WebSocketSecurityMetrics metrics,
                           CorsProperties corsProperties) {
        this.chatHandler = chatHandler;
        this.signalingHandler = signalingHandler;
        this.meetingHandler = meetingHandler;
        this.securityInterceptor = securityInterceptor;
        this.messageRateLimiter = messageRateLimiter;
        this.securityLogger = securityLogger;
        this.metrics = metrics;
        this.corsProperties = corsProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        var securedChat = new SecureWebSocketHandlerDecorator(
            chatHandler, messageRateLimiter, securityInterceptor, securityLogger, metrics);
        var securedSignaling = new SecureWebSocketHandlerDecorator(
            signalingHandler, messageRateLimiter, securityInterceptor, securityLogger, metrics);

        var chatRegistration = registry.addHandler(securedChat, "/ws/chat")
                .addInterceptors(securityInterceptor);

        var signalingRegistration = registry.addHandler(securedSignaling, "/ws/signaling")
                .addInterceptors(securityInterceptor);

        var meetingRegistration = registry.addHandler(meetingHandler, "/ws/meeting/{meetingId}")
                .addInterceptors(securityInterceptor);

        List<String> origins = corsProperties.getAllowedOrigins();

        if (origins != null && !origins.isEmpty() && !origins.contains("*")) {
            String[] originArray = origins.stream()
                    .filter(o -> o.startsWith("http://") || o.startsWith("https://"))
                    .toArray(String[]::new);
            if (originArray.length > 0) {
                chatRegistration.setAllowedOrigins(originArray);
                signalingRegistration.setAllowedOrigins(originArray);
                meetingRegistration.setAllowedOrigins(originArray);
                log.info("WebSocket allowed origins: {}", (Object) originArray);
            } else {
                log.warn("No valid WebSocket allowed origins configured");
            }
        } else {
            log.warn("No WebSocket allowed origins configured");
        }
    }
}
