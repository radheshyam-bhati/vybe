package com.pscp.remotecontrol;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Issues and verifies short-lived (60s) HMAC-SHA256 remote-control capability tokens
 * bound to {callId, shareId, hostId, controllerId, sessionId, expiry}, plus per-session
 * ephemeral HMAC keys used by the host agent to authenticate every input event.
 */
@Service
public class RemoteControlCapabilityService {

    public static final Duration TOKEN_TTL = Duration.ofSeconds(60);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder B64_ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DEC = Base64.getUrlDecoder();

    private final byte[] signingKey;
    private final ObjectMapper mapper = new ObjectMapper();

    public RemoteControlCapabilityService(
            @Value("${vybe.remote-control.signing-secret:}") String configuredSecret) {
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            this.signingKey = configuredSecret.getBytes(StandardCharsets.UTF_8);
        } else {
            byte[] ephemeral = new byte[32];
            RANDOM.nextBytes(ephemeral);
            this.signingKey = ephemeral;
        }
    }

    public String generateEphemeralSessionKeyB64() {
        byte[] key = new byte[32];
        RANDOM.nextBytes(key);
        return B64_ENC.encodeToString(key);
    }

    public String issueToken(String callId,
                             String shareId,
                             UUID hostId,
                             UUID controllerId,
                             String sessionId,
                             String mode,
                             Instant now) {
        try {
            long exp = now.plus(TOKEN_TTL).getEpochSecond();
            Map<String, Object> claims = new LinkedHashMap<>();
            claims.put("callId", callId);
            claims.put("shareId", shareId);
            claims.put("hostId", hostId.toString());
            claims.put("controllerId", controllerId.toString());
            claims.put("sessionId", sessionId);
            claims.put("mode", mode);
            claims.put("exp", exp);

            String payloadB64 = B64_ENC.encodeToString(mapper.writeValueAsBytes(claims));
            byte[] sig = hmacSha256(signingKey, payloadB64.getBytes(StandardCharsets.UTF_8));
            return payloadB64 + "." + B64_ENC.encodeToString(sig);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to issue remote-control capability token", e);
        }
    }

    public Optional<Map<String, Object>> verifyToken(String token, Instant now) {
        if (token == null || token.isBlank()) return Optional.empty();
        String[] parts = token.split("\\.");
        if (parts.length != 2) return Optional.empty();
        try {
            byte[] expectedSig = hmacSha256(signingKey, parts[0].getBytes(StandardCharsets.UTF_8));
            byte[] actualSig = B64_DEC.decode(parts[1]);
            if (!MessageDigest.isEqual(expectedSig, actualSig)) {
                return Optional.empty();
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> claims = mapper.readValue(B64_DEC.decode(parts[0]), Map.class);
            Object expObj = claims.get("exp");
            if (!(expObj instanceof Number n) || now.getEpochSecond() >= n.longValue()) {
                return Optional.empty();
            }
            return Optional.of(claims);
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private static byte[] hmacSha256(byte[] key, byte[] data) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }
}
