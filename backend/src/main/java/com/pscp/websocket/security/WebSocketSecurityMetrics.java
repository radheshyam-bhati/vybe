package com.pscp.websocket.security;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class WebSocketSecurityMetrics {

    private static final Logger log = LoggerFactory.getLogger(WebSocketSecurityMetrics.class);

    private final MeterRegistry meterRegistry;
    private final ConcurrentConnectionTracker connectionTracker;

    private final AtomicInteger activeConnections = new AtomicInteger(0);
    private final AtomicLong failedUpgrades = new AtomicLong(0);
    private final AtomicLong blockedIps = new AtomicLong(0);
    private final AtomicLong blockedUsers = new AtomicLong(0);
    private final AtomicLong rateLimitedRequests = new AtomicLong(0);
    private final AtomicLong messageFloodAttempts = new AtomicLong(0);
    private final AtomicLong connectionAttempts = new AtomicLong(0);
    private final AtomicLong originViolations = new AtomicLong(0);
    private final AtomicLong redisHealthy = new AtomicLong(1);

    private final Counter failedUpgradesCounter;
    private final Counter rateLimitedCounter;
    private final Counter messageFloodCounter;
    private final Counter originViolationCounter;

    public WebSocketSecurityMetrics(MeterRegistry meterRegistry,
                                    ConcurrentConnectionTracker connectionTracker) {
        this.meterRegistry = meterRegistry;
        this.connectionTracker = connectionTracker;

        this.failedUpgradesCounter = Counter.builder("websocket.upgrades.failed")
            .description("Failed WebSocket upgrade attempts")
            .register(meterRegistry);

        this.rateLimitedCounter = Counter.builder("websocket.rate_limited")
            .description("Rate-limited WebSocket requests")
            .register(meterRegistry);

        this.messageFloodCounter = Counter.builder("websocket.message_flood")
            .description("Message flood attempts blocked")
            .register(meterRegistry);

        this.originViolationCounter = Counter.builder("websocket.origin_violations")
            .description("Origin validation failures")
            .register(meterRegistry);
    }

    @PostConstruct
    @SuppressWarnings("null")
    public void init() {
        Gauge.builder("websocket.connections.active", activeConnections, AtomicInteger::get)
            .description("Current active WebSocket connections")
            .register(meterRegistry);

        Gauge.builder("websocket.connections.total", connectionTracker, ConcurrentConnectionTracker::getTotalConnections)
            .description("Total active WebSocket connections across all handlers")
            .register(meterRegistry);

        Gauge.builder("websocket.blocked.ips", blockedIps, AtomicLong::get)
            .description("Currently blocked IP addresses")
            .register(meterRegistry);

        Gauge.builder("websocket.blocked.users", blockedUsers, AtomicLong::get)
            .description("Currently blocked users")
            .register(meterRegistry);

        Gauge.builder("websocket.redis.healthy", redisHealthy, AtomicLong::get)
            .description("Redis connection status (1=healthy, 0=unhealthy)")
            .register(meterRegistry);

        log.info("WebSocket security metrics initialized");
    }

    public void incrementActiveConnections() {
        activeConnections.incrementAndGet();
    }

    public void decrementActiveConnections() {
        activeConnections.decrementAndGet();
    }

    public void incrementFailedUpgrades() {
        failedUpgrades.incrementAndGet();
        failedUpgradesCounter.increment();
    }

    public void incrementBlockedIps() {
        blockedIps.incrementAndGet();
    }

    public void decrementBlockedIps() {
        blockedIps.decrementAndGet();
    }

    public void incrementBlockedUsers() {
        blockedUsers.incrementAndGet();
    }

    public void decrementBlockedUsers() {
        blockedUsers.decrementAndGet();
    }

    public void incrementRateLimited() {
        rateLimitedRequests.incrementAndGet();
        rateLimitedCounter.increment();
    }

    public void incrementMessageFlood() {
        messageFloodAttempts.incrementAndGet();
        messageFloodCounter.increment();
    }

    public void incrementConnectionAttempts() {
        connectionAttempts.incrementAndGet();
    }

    public void incrementOriginViolations() {
        originViolations.incrementAndGet();
        originViolationCounter.increment();
    }

    public void setRedisHealthy(boolean healthy) {
        redisHealthy.set(healthy ? 1 : 0);
    }
}
