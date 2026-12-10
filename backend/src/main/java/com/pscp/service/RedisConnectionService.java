package com.pscp.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.stereotype.Service;

import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class RedisConnectionService {

    private static final Logger log = LoggerFactory.getLogger(RedisConnectionService.class);

    private final RedisConnectionFactory connectionFactory;
    private final AtomicBoolean available = new AtomicBoolean(false);

    public RedisConnectionService(RedisConnectionFactory connectionFactory) {
        this.connectionFactory = connectionFactory;
    }

    @PostConstruct
    public void init() {
        checkConnection();
    }

    public boolean isAvailable() {
        return available.get();
    }

    public void markAvailable() {
        available.set(true);
    }

    public void markUnavailable() {
        available.set(false);
    }

    public boolean checkConnection() {
        try {
            try (var connection = connectionFactory.getConnection()) {
                String pong = connection.ping();
                boolean ok = "PONG".equalsIgnoreCase(pong);
                available.set(ok);
                if (ok) {
                    log.info("Redis connection established");
                } else {
                    log.warn("Redis ping returned unexpected: {}", pong);
                }
                return ok;
            }
        } catch (Exception e) {
            available.set(false);
            log.warn("Redis connection failed: {}", e.getMessage());
            return false;
        }
    }
}
