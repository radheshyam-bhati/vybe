package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import com.pscp.entity.User;
import com.pscp.service.RedisConnectionService;
import com.pscp.service.SessionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.HttpHeaders;
import org.springframework.http.server.ServerHttpAsyncRequestControl;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.socket.WebSocketHandler;

import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.time.Duration;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class WebSocketSecurityTest {

    @Mock private StringRedisTemplate redisTemplate;
    @Mock private RedisConnectionService redisConnectionService;
    @Mock private SessionService sessionService;
    @Mock private WebSocketSecurityLogger securityLogger;
    @Mock private ServerHttpResponse response;
    @Mock private WebSocketHandler wsHandler;
    @Mock private ValueOperations<String, String> valueOps;

    private WebSocketSecurityProperties properties;
    private WebSocketRateLimiter rateLimiter;
    private TemporaryBlockManager blockManager;
    private ConcurrentConnectionTracker connectionTracker;
    private OriginValidator originValidator;
    private WebSocketSecurityHandshakeInterceptor interceptor;
    private WebSocketMessageRateLimiter messageRateLimiter;

    private final User testUser = createTestUser();

    @BeforeEach
    void setUp() {
        properties = createDefaultProperties();

        rateLimiter = new WebSocketRateLimiter(redisTemplate, redisConnectionService, properties, securityLogger);
        blockManager = new TemporaryBlockManager(redisTemplate, redisConnectionService, properties, securityLogger);
        connectionTracker = new ConcurrentConnectionTracker(properties, securityLogger);
        originValidator = new OriginValidator(properties);
        messageRateLimiter = new WebSocketMessageRateLimiter(redisTemplate, redisConnectionService, properties);

        rateLimiter.resetInMemory();
        messageRateLimiter.cleanupInMemory();

        WebSocketSecurityMetrics metrics = mock(WebSocketSecurityMetrics.class);
        interceptor = new WebSocketSecurityHandshakeInterceptor(
            sessionService, rateLimiter, blockManager, connectionTracker,
            originValidator, securityLogger, metrics, properties);
    }

    // ── Successful Upgrade ─────────────────────────────────────────

    @Test
    void successfulUpgrade_allowsConnection() {
        TestRequest req = TestRequest.create()
            .withCookie("valid-token", "device-1")
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("192.168.1.1")
            .withPath("/ws/chat");

        when(sessionService.validateSession("valid-token")).thenReturn(Optional.of(testUser));

        Map<String, Object> attrs = new HashMap<>();
        boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);

        assertTrue(result);
        assertNotNull(attrs.get("user"));
        assertNotNull(attrs.get("sessionId"));
        assertEquals(testUser.getId(), ((User) attrs.get("user")).getId());
    }

    // ── Failed Upgrade ────────────────────────────────────────────

    @Test
    void failedUpgrade_noCookies_rejected() {
        TestRequest req = TestRequest.create()
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("192.168.1.1")
            .withPath("/ws/chat");

        Map<String, Object> attrs = new HashMap<>();
        boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);
        assertFalse(result);
    }

    @Test
    void failedUpgrade_invalidSession_rejected() {
        TestRequest req = TestRequest.create()
            .withCookie("invalid-token", null)
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("192.168.1.1")
            .withPath("/ws/chat");

        when(sessionService.validateSession("invalid-token")).thenReturn(Optional.empty());

        Map<String, Object> attrs = new HashMap<>();
        boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);
        assertFalse(result);
    }

    // ── Expired / Invalid Session ─────────────────────────────────

    @Test
    void expiredSession_rejected() {
        TestRequest req = TestRequest.create()
            .withCookie("expired-token", null)
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("192.168.1.1")
            .withPath("/ws/chat");

        when(sessionService.validateSession("expired-token")).thenReturn(Optional.empty());

        Map<String, Object> attrs = new HashMap<>();
        boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);
        assertFalse(result);
    }

    @Test
    void invalidSession_rejected() {
        TestRequest req = TestRequest.create()
            .withCookie("bad-token", null)
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("192.168.1.1")
            .withPath("/ws/chat");

        when(sessionService.validateSession("bad-token")).thenThrow(new RuntimeException("Validation error"));

        Map<String, Object> attrs = new HashMap<>();
        boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);
        assertFalse(result);
    }

    // ── Handshake Flooding ────────────────────────────────────────

    @Test
    void handshakeFlood_triggersRateLimit() {
        TestRequest req = TestRequest.create()
            .withCookie("valid-token", "device-1")
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("10.0.0.1")
            .withPath("/ws/chat");

        when(sessionService.validateSession("valid-token")).thenReturn(Optional.of(testUser));

        WebSocketSecurityProperties.Upgrade upgradeCfg = properties.getRateLimit().getUpgrade();
        Map<String, Object> attrs = new HashMap<>();

        rateLimiter.resetInMemory();

        for (int i = 0; i < upgradeCfg.getMaxAttempts(); i++) {
            attrs.clear();
            boolean result = interceptor.beforeHandshake(req, response, wsHandler, attrs);
            assertTrue(result, "Attempt " + (i + 1) + " should be allowed");
        }

        attrs.clear();
        assertFalse(interceptor.beforeHandshake(req, response, wsHandler, attrs),
            "Attempt after rate limit should be blocked");

        verify(securityLogger, atLeastOnce())
            .logRateLimitViolation(anyString(), anyString(), anyString(), any(), anyLong(), anyLong());
    }

    // ── Temporary Blocking ────────────────────────────────────────

    @Test
    void temporaryBlock_escalatesCorrectly() {
        // Rejected handshakes (no session cookie) accumulate failures and escalate to a block.
        TestRequest req = TestRequest.create()
            .withDefaultOrigin()
            .withValidWebSocketHeaders()
            .withIp("10.0.0.2")
            .withPath("/ws/chat");

        WebSocketSecurityProperties.Upgrade upgradeCfg = properties.getRateLimit().getUpgrade();
        Map<String, Object> attrs = new HashMap<>();

        for (int i = 0; i < upgradeCfg.getMaxAttempts(); i++) {
            attrs.clear();
            interceptor.beforeHandshake(req, response, wsHandler, attrs);
        }

        assertTrue(blockManager.isBlocked("10.0.0.2"));
    }

    @Test
    void temporaryBlock_escalatingPenalties() {
        WebSocketSecurityProperties.Block cfg = properties.getBlock();

        for (int i = 0; i < cfg.getThreshold1(); i++) {
            blockManager.recordFailure("10.0.0.103");
        }
        verify(securityLogger).logTemporaryBan(eq("ip:10.0.0.103"), eq("ip"),
            eq(cfg.getDuration1().toMinutes()), eq(cfg.getThreshold1()), anyString());

        for (int i = cfg.getThreshold1(); i < cfg.getThreshold2(); i++) {
            blockManager.recordFailure("10.0.0.103");
        }
        verify(securityLogger).logTemporaryBan(eq("ip:10.0.0.103"), eq("ip"),
            eq(cfg.getDuration2().toMinutes()), eq(cfg.getThreshold2()), anyString());
    }

    // ── Concurrent Connection Limits ──────────────────────────────

    @Test
    void concurrentConnectionLimitEnforced() {
        String ip = "10.0.0.3";
        int maxPerUser = properties.getConnection().getMaxPerUser();

        for (int i = 0; i < maxPerUser; i++) {
            assertTrue(connectionTracker.tryRegister(
                UUID.randomUUID().toString(), testUser.getId(), ip, "device-" + i, "/ws/chat"),
                "Connection " + (i + 1) + " should be allowed");
        }

        assertFalse(connectionTracker.tryRegister(
            UUID.randomUUID().toString(), testUser.getId(), ip, "device-extra", "/ws/chat"),
            "Connection beyond limit should be blocked");
    }

    @Test
    void connectionPerIpLimitEnforced() {
        String ip = "10.0.0.4";
        int maxPerIp = properties.getConnection().getMaxPerIp();

        for (int i = 0; i < maxPerIp; i++) {
            assertTrue(connectionTracker.tryRegister(
                UUID.randomUUID().toString(), UUID.randomUUID(), ip, "device-" + i, "/ws/chat"),
                "Connection " + (i + 1) + " should be allowed");
        }

        assertFalse(connectionTracker.tryRegister(
            UUID.randomUUID().toString(), UUID.randomUUID(), ip, "device-extra", "/ws/chat"),
            "Connection beyond IP limit should be blocked");
    }

    @Test
    void connectionPerDeviceLimitEnforced() {
        String ip = "10.0.0.5";
        String deviceId = "device-same";
        int maxPerDevice = properties.getConnection().getMaxPerDevice();

        for (int i = 0; i < maxPerDevice; i++) {
            assertTrue(connectionTracker.tryRegister(
                UUID.randomUUID().toString(), UUID.randomUUID(), ip, deviceId, "/ws/chat"),
                "Connection " + (i + 1) + " should be allowed");
        }

        assertFalse(connectionTracker.tryRegister(
            UUID.randomUUID().toString(), UUID.randomUUID(), ip, deviceId, "/ws/chat"),
            "Connection beyond device limit should be blocked");
    }

    @Test
    void connectionUnregister_releasesSlot() {
        String sessionId = UUID.randomUUID().toString();
        assertTrue(connectionTracker.tryRegister(
            sessionId, testUser.getId(), "10.0.0.6", "device-1", "/ws/chat"));

        assertEquals(1, connectionTracker.getConnectionsByUser(testUser.getId()));
        assertEquals(1, connectionTracker.getConnectionsByIp("10.0.0.6"));

        connectionTracker.unregister(sessionId);

        assertEquals(0, connectionTracker.getConnectionsByUser(testUser.getId()));
        assertEquals(0, connectionTracker.getConnectionsByIp("10.0.0.6"));
    }

    // ── Origin Validation ─────────────────────────────────────────

    @Test
    void originValidation_validOrigin_allows() {
        TestRequest req = TestRequest.create()
            .withOrigin("http://localhost:8080")
            .withHost("localhost:8080")
            .withValidWebSocketHeaders()
            .withPath("/ws/chat");

        assertTrue(originValidator.validate(req, "10.0.0.1"));
    }

    @Test
    void originValidation_invalidOrigin_rejects() {
        TestRequest req = TestRequest.create()
            .withOrigin("https://evil.com")
            .withHost("localhost:8080")
            .withValidWebSocketHeaders()
            .withPath("/ws/chat");

        assertFalse(originValidator.validate(req, "10.0.0.1"));
    }

    @Test
    void originValidation_missingUpgradeHeader_rejects() {
        TestRequest req = TestRequest.create()
            .withOrigin("http://localhost:8080")
            .withHost("localhost:8080")
            .withPath("/ws/chat");

        assertFalse(originValidator.validate(req, "10.0.0.1"));
    }

    @Test
    void originValidation_missingSecWebSocketKey_rejects() {
        TestRequest req = TestRequest.create()
            .withOrigin("http://localhost:8080")
            .withHost("localhost:8080")
            .withHeader("Upgrade", "websocket")
            .withHeader("Connection", "Upgrade")
            .withHeader("Sec-WebSocket-Version", "13")
            .withPath("/ws/chat");

        assertFalse(originValidator.validate(req, "10.0.0.1"));
    }

    // ── Message Rate Limiting ──────────────────────────────────────

    @Test
    void messageRateLimiting_chatMessage_allowsWithinLimit() {
        int limit = properties.getRateLimit().getMessage().getChatPerSecond();
        for (int i = 0; i < limit; i++) {
            assertTrue(messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1"));
        }
        assertFalse(messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1"));
    }

    @Test
    void messageRateLimiting_typing_allowsWithinLimit() {
        int limit = properties.getRateLimit().getMessage().getTypingPerSecond();
        for (int i = 0; i < limit; i++) {
            assertTrue(messageRateLimiter.allowMessage(testUser.getId(), "typing", "session-1"));
        }
        assertFalse(messageRateLimiter.allowMessage(testUser.getId(), "typing", "session-1"));
    }

    @Test
    void messageRateLimiting_differentTypes_independent() {
        int chatLimit = properties.getRateLimit().getMessage().getChatPerSecond();
        for (int i = 0; i < chatLimit; i++) {
            messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1");
        }
        assertTrue(messageRateLimiter.allowMessage(testUser.getId(), "typing", "session-1"),
            "Typing should still be allowed even if chat is rate-limited");
    }

    @Test
    void messageRateLimiting_differentUsers_independent() {
        int limit = properties.getRateLimit().getMessage().getChatPerSecond();
        for (int i = 0; i < limit; i++) {
            messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1");
        }
        assertTrue(messageRateLimiter.allowMessage(UUID.randomUUID(), "message.send", "session-2"),
            "Different user should not be rate-limited");
    }

    // ── Redis Fallback ─────────────────────────────────────────────

    @Test
    void redisAvailable_fallbackToInMemory_onFailure() {
        when(redisConnectionService.isAvailable()).thenReturn(true);
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.increment(anyString())).thenThrow(new RuntimeException("Redis down"));

        assertTrue(messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1"),
            "Should fall back to in-memory when Redis fails");
    }

    @Test
    void redisUnavailable_usesInMemory() {
        when(redisConnectionService.isAvailable()).thenReturn(false);
        assertTrue(messageRateLimiter.allowMessage(testUser.getId(), "message.send", "session-1"),
            "Should work with in-memory when Redis is unavailable");
    }

    @Test
    void rateLimiter_redisAvailable_success() {
        when(redisConnectionService.isAvailable()).thenReturn(true);
        when(redisTemplate.execute(any(), anyList(), anyString(), anyString(), anyString(), anyString()))
            .thenReturn(1L);

        assertTrue(rateLimiter.tryAcquire("test-key", 5, Duration.ofSeconds(15), Duration.ofSeconds(30)));
    }

    @Test
    void rateLimiter_redisUnavailable_usesInMemory() {
        when(redisConnectionService.isAvailable()).thenReturn(false);

        int limit = properties.getRateLimit().getUpgrade().getMaxAttempts();
        for (int i = 0; i < limit; i++) {
            assertTrue(rateLimiter.tryAcquire("test-key", limit, Duration.ofSeconds(15), Duration.ofSeconds(30)));
        }
        assertFalse(rateLimiter.tryAcquire("test-key", limit, Duration.ofSeconds(15), Duration.ofSeconds(30)));
    }

    // ── Block Manager ─────────────────────────────────────────────

    @Test
    void blockManager_recordsAndChecksBlock() {
        assertFalse(blockManager.isBlocked("10.0.0.100"));

        int threshold = properties.getBlock().getThreshold1();
        for (int i = 0; i < threshold; i++) {
            blockManager.recordFailure("10.0.0.100");
        }

        assertTrue(blockManager.isBlocked("10.0.0.100"));
    }

    @Test
    void blockManager_clearRemovesBlock() {
        int threshold = properties.getBlock().getThreshold1();
        for (int i = 0; i < threshold; i++) {
            blockManager.recordFailure("10.0.0.101");
        }
        assertTrue(blockManager.isBlocked("10.0.0.101"));
        blockManager.clearFailures("10.0.0.101");
        assertFalse(blockManager.isBlocked("10.0.0.101"));
    }

    @Test
    void blockManager_userBlockRecorded() {
        for (int i = 0; i < properties.getBlock().getThreshold1(); i++) {
            blockManager.recordFailure(testUser.getId(), "10.0.0.102");
        }
        assertTrue(blockManager.isBlocked(testUser.getId(), "10.0.0.102"));
    }

    // ── Connection Tracker Basics ─────────────────────────────────

    @Test
    void concurrentConnectionTracker_totalConnections() {
        assertEquals(0, connectionTracker.getTotalConnections());
        connectionTracker.tryRegister("s1", testUser.getId(), "10.0.0.200", "d1", "/ws/chat");
        assertEquals(1, connectionTracker.getTotalConnections());
        connectionTracker.tryRegister("s2", UUID.randomUUID(), "10.0.0.201", "d2", "/ws/chat");
        assertEquals(2, connectionTracker.getTotalConnections());
        connectionTracker.unregister("s1");
        assertEquals(1, connectionTracker.getTotalConnections());
    }

    @Test
    void isConnected_afterRegister_returnsTrue() {
        assertFalse(connectionTracker.isConnected(testUser.getId()));
        connectionTracker.tryRegister("s1", testUser.getId(), "10.0.0.202", "d1", "/ws/chat");
        assertTrue(connectionTracker.isConnected(testUser.getId()));
        connectionTracker.unregister("s1");
        assertFalse(connectionTracker.isConnected(testUser.getId()));
    }

    // ── Helpers ───────────────────────────────────────────────────

    private User createTestUser() {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("test@example.com");
        user.setUsername("testuser");
        user.setDisplayName("Test User");
        user.setEmailVerified(true);
        user.setActive(true);
        return user;
    }

    private WebSocketSecurityProperties createDefaultProperties() {
        return new WebSocketSecurityProperties(
            new WebSocketSecurityProperties.RateLimit(
                new WebSocketSecurityProperties.Upgrade(5, Duration.ofSeconds(15), Duration.ofSeconds(30)),
                new WebSocketSecurityProperties.Message(5, 3, 2, 5, 10, 2, 2, 1, 10)
            ),
            new WebSocketSecurityProperties.Block(
                3, Duration.ofMinutes(1),
                5, Duration.ofMinutes(5),
                7, Duration.ofMinutes(15),
                9, Duration.ofMinutes(30),
                10, Duration.ofHours(1)
            ),
            new WebSocketSecurityProperties.Connection(5, 10, 5),
            new WebSocketSecurityProperties.Origin(List.of("http://localhost:8080"))
        );
    }

    private static class TestRequest implements ServerHttpRequest {

        private final HttpHeaders headers = new HttpHeaders();
        private String path = "/ws/chat";
        private String ip = "127.0.0.1";
        private int port = 8888;

        static TestRequest create() { return new TestRequest(); }

        TestRequest withCookie(String sessionToken, String deviceId) {
            StringBuilder sb = new StringBuilder();
            if (sessionToken != null) sb.append("__Host-user_session=").append(sessionToken);
            if (deviceId != null) sb.append("; device_id=").append(deviceId);
            headers.add("Cookie", sb.toString());
            return this;
        }

        TestRequest withDefaultOrigin() {
            headers.add("Origin", "http://localhost:8080");
            headers.add("Host", "localhost:8080");
            return this;
        }

        TestRequest withValidWebSocketHeaders() {
            headers.add("Upgrade", "websocket");
            headers.add("Connection", "Upgrade");
            headers.add("Sec-WebSocket-Version", "13");
            headers.add("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==");
            return this;
        }

        TestRequest withOrigin(String origin) {
            headers.add("Origin", origin);
            return this;
        }

        TestRequest withHost(String host) {
            headers.add("Host", host);
            return this;
        }

        TestRequest withHeader(String name, String value) {
            headers.add(name, value);
            return this;
        }

        TestRequest withIp(String ip) {
            this.ip = ip;
            return this;
        }

        TestRequest withPath(String path) {
            this.path = path;
            return this;
        }

        @Override public HttpHeaders getHeaders() { return headers; }
        @Override public URI getURI() { return URI.create(path); }

        @Override
        public InetSocketAddress getRemoteAddress() {
            return InetSocketAddress.createUnresolved(ip, port);
        }

        @Override public org.springframework.http.HttpMethod getMethod() { return org.springframework.http.HttpMethod.GET; }
        @Override public java.security.Principal getPrincipal() { return null; }
        @Override public InetSocketAddress getLocalAddress() { return null; }
        @Override public InputStream getBody() { return InputStream.nullInputStream(); }
        @Override
        public ServerHttpAsyncRequestControl getAsyncRequestControl(ServerHttpResponse response) {
            throw new UnsupportedOperationException();
        }

    }
}
