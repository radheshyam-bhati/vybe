package com.pscp.controller;

import com.pscp.service.MediaTokenService;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@Tag(name = "Health", description = "Application health check endpoints")
@RestController
public class HealthController {

    private final DataSource dataSource;
    private final ObjectProvider<RedisConnectionFactory> redisConnectionFactoryProvider;
    private final MediaTokenService mediaTokenService;

    public HealthController(
            DataSource dataSource,
            ObjectProvider<RedisConnectionFactory> redisConnectionFactoryProvider,
            MediaTokenService mediaTokenService) {
        this.dataSource = dataSource;
        this.redisConnectionFactoryProvider = redisConnectionFactoryProvider;
        this.mediaTokenService = mediaTokenService;
    }

    @GetMapping({"/api/health", "/health"})
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "UP",
                "timestamp", Instant.now().toString(),
                "version", "1.0.0-SNAPSHOT"
        ));
    }

    @GetMapping("/api/health/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        boolean dbUp = checkDatabase();
        String redisStatus = checkRedis();
        boolean mediaConfigured = mediaTokenService.isConfigured();

        Map<String, Object> checks = new LinkedHashMap<>();
        checks.put("database", dbUp ? "UP" : "DOWN");
        checks.put("redis", redisStatus);
        checks.put("media", mediaConfigured ? "CONFIGURED" : "UNCONFIGURED");

        String overall = dbUp ? "UP" : "DEGRADED";
        HttpStatus status = dbUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;

        return ResponseEntity.status(status).body(Map.of(
                "status", overall,
                "timestamp", Instant.now().toString(),
                "version", "1.0.0-SNAPSHOT",
                "checks", checks
        ));
    }

    private boolean checkDatabase() {
        try (Connection conn = dataSource.getConnection()) {
            return conn.isValid(2);
        } catch (Exception e) {
            return false;
        }
    }

    private String checkRedis() {
        RedisConnectionFactory factory = redisConnectionFactoryProvider.getIfAvailable();
        if (factory == null) {
            return "NOT_CONFIGURED";
        }
        try (RedisConnection conn = factory.getConnection()) {
            String pong = conn.ping();
            return "PONG".equalsIgnoreCase(pong) ? "UP" : "DOWN";
        } catch (Exception e) {
            return "DOWN";
        }
    }
}
