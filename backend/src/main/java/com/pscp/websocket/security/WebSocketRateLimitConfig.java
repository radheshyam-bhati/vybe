package com.pscp.websocket.security;

import io.github.resilience4j.ratelimiter.RateLimiter;
import io.github.resilience4j.ratelimiter.RateLimiterConfig;
import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/**
 * WebSocket Rate Limiter Configuration
 * Uses Resilience4j for per-connection and global rate limiting
 */
@Configuration
public class WebSocketRateLimitConfig {

    @Bean
    public RateLimiterRegistry rateLimiterRegistry() {
        // Per-connection rate limiter: 30 messages per second
        RateLimiterConfig perConnectionConfig = RateLimiterConfig.custom()
                .limitRefreshPeriod(Duration.ofSeconds(1))
                .limitForPeriod(30)
                .timeoutDuration(Duration.ofMillis(100))
                .build();

        // Global rate limiter: 1000 messages per second across all connections
        RateLimiterConfig globalConfig = RateLimiterConfig.custom()
                .limitRefreshPeriod(Duration.ofSeconds(1))
                .limitForPeriod(1000)
                .timeoutDuration(Duration.ofMillis(50))
                .build();

        RateLimiterRegistry registry = RateLimiterRegistry.ofDefaults();
        registry.rateLimiter("websocket-per-connection", perConnectionConfig);
        registry.rateLimiter("websocket-global", globalConfig);
        return registry;
    }

    @Bean
    public RateLimiter perConnectionRateLimiter(RateLimiterRegistry registry) {
        return registry.rateLimiter("websocket-per-connection");
    }

    @Bean
    public RateLimiter globalRateLimiter(RateLimiterRegistry registry) {
        return registry.rateLimiter("websocket-global");
    }
}