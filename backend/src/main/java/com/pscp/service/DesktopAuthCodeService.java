package com.pscp.service;

import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DesktopAuthCodeService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long TTL_SECONDS = 90;

    private record Entry(UUID userId, Instant expiresAt) {}

    private final ConcurrentHashMap<String, Entry> codes = new ConcurrentHashMap<>();

    public String createCode(UUID userId) {
        Instant now = Instant.now();
        codes.entrySet().removeIf(e -> e.getValue().expiresAt().isBefore(now));
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        codes.put(code, new Entry(userId, now.plusSeconds(TTL_SECONDS)));
        return code;
    }

    public Optional<UUID> consumeCode(String code) {
        if (code == null || code.isBlank()) {
            return Optional.empty();
        }
        Entry entry = codes.remove(code.trim());
        if (entry == null || entry.expiresAt().isBefore(Instant.now())) {
            return Optional.empty();
        }
        return Optional.of(entry.userId());
    }
}
