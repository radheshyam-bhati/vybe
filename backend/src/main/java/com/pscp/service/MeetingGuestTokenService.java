package com.pscp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Mints and verifies short-lived HMAC-SHA256 tokens for unauthenticated meeting guests.
 * Guest tokens are strictly scoped to a single {@code meetingId} and never grant access
 * to user accounts, contacts, private conversations, or workspace APIs.
 */
@Service
public class MeetingGuestTokenService {

    private static final long DEFAULT_TTL_SECONDS = 8 * 3600L;
    private final ObjectMapper mapper = new ObjectMapper();
    private final byte[] secretBytes;

    public MeetingGuestTokenService(
            @Value("${vybe.security.guest-token-secret:${livekit.api.secret:vybe-dev-guest-secret-change-in-prod}}") String secret) {
        this.secretBytes = secret.getBytes(StandardCharsets.UTF_8);
    }

    public record GuestClaims(UUID meetingId, String guestId, String displayName, Instant expiresAt) {}

    public String issueToken(UUID meetingId, String guestId, String displayName) {
        try {
            long exp = Instant.now().plusSeconds(DEFAULT_TTL_SECONDS).getEpochSecond();
            String payloadJson = mapper.writeValueAsString(Map.of(
                    "mid", meetingId.toString(),
                    "gid", guestId,
                    "name", displayName,
                    "exp", exp
            ));
            String payloadB64 = Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
            String sigB64 = sign(payloadB64);
            return payloadB64 + "." + sigB64;
        } catch (Exception e) {
            throw new IllegalStateException("Could not issue guest token", e);
        }
    }

    public Optional<GuestClaims> verifyToken(String token, UUID expectedMeetingId) {
        if (token == null || token.isBlank() || expectedMeetingId == null) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.");
        if (parts.length != 2) return Optional.empty();
        try {
            String expectedSig = sign(parts[0]);
            if (!MessageDigest.isEqual(expectedSig.getBytes(StandardCharsets.UTF_8),
                    parts[1].getBytes(StandardCharsets.UTF_8))) {
                return Optional.empty();
            }
            byte[] decoded = Base64.getUrlDecoder().decode(parts[0]);
            var node = mapper.readTree(decoded);
            UUID mid = UUID.fromString(node.path("mid").asText());
            if (!expectedMeetingId.equals(mid)) return Optional.empty();
            Instant exp = Instant.ofEpochSecond(node.path("exp").asLong(0));
            if (Instant.now().isAfter(exp)) return Optional.empty();
            String gid = node.path("gid").asText();
            String name = node.path("name").asText("Guest");
            if (gid.isBlank()) return Optional.empty();
            return Optional.of(new GuestClaims(mid, gid, name, exp));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private String sign(String data) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
        byte[] raw = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }
}
