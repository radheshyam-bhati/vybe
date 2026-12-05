package com.pscp.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/webauthn")
public class WebAuthnController {

    private final UserSessionExtractor sessionExtractor;
    private final Map<String, ChallengeEntry> challenges = new ConcurrentHashMap<>();
    private final Map<String, CredentialEntry> credentials = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper = new ObjectMapper();

    private static final String RP_ID = "localhost";
    private static final String RP_NAME = "Vybe";

    public WebAuthnController(UserSessionExtractor sessionExtractor) {
        this.sessionExtractor = sessionExtractor;
    }

    @GetMapping("/register/begin")
    public ResponseEntity<?> beginRegistration(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var user = userOpt.get();
        byte[] challenge = generateChallenge();
        String challengeId = UUID.randomUUID().toString();

        challenges.put(challengeId, new ChallengeEntry(challenge, user.getId().toString(), System.currentTimeMillis()));

        Map<String, Object> publicKey = new LinkedHashMap<>();
        publicKey.put("challenge", Base64.getUrlEncoder().withoutPadding().encodeToString(challenge));
        publicKey.put("rp", Map.of("id", RP_ID, "name", RP_NAME));
        publicKey.put("user", Map.of(
                "id", Base64.getUrlEncoder().withoutPadding().encodeToString(user.getId().toString().getBytes(StandardCharsets.UTF_8)),
                "name", user.getUsername(),
                "displayName", user.getDisplayName()
        ));
        publicKey.put("pubKeyCredParams", List.of(
                Map.of("type", "public-key", "alg", -7),
                Map.of("type", "public-key", "alg", -257)
        ));
        publicKey.put("authenticatorSelection", Map.of(
                "residentKey", "preferred",
                "userVerification", "preferred"
        ));
        publicKey.put("attestation", "none");
        publicKey.put("challengeId", challengeId);
        publicKey.put("timeout", 60000);

        return ResponseEntity.ok(Map.of("success", true, "data", publicKey));
    }

    @PostMapping("/register/complete")
    public ResponseEntity<?> completeRegistration(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String challengeId = (String) body.get("challengeId");
        ChallengeEntry entry = challenges.remove(challengeId);
        if (entry == null || !entry.userId.equals(userOpt.get().getId().toString())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid challenge."));
        }

        String credentialId = (String) body.get("id");
        String clientDataJSON = (String) body.get("clientDataJSON");
        @SuppressWarnings("unchecked")
        Map<String, Object> response = (Map<String, Object>) body.get("response");

        if (credentialId == null || clientDataJSON == null || response == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing required fields."));
        }

        try {
            String decodedClientData = new String(Base64.getUrlDecoder().decode(clientDataJSON), StandardCharsets.UTF_8);
            @SuppressWarnings("unchecked")
            Map<String, Object> clientData = objectMapper.readValue(decodedClientData, Map.class);
            String clientChallenge = (String) clientData.get("challenge");
            String origin = (String) clientData.get("origin");

            String expectedChallenge = Base64.getUrlEncoder().withoutPadding().encodeToString(entry.challenge);
            if (!expectedChallenge.equals(clientChallenge)) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Challenge mismatch."));
            }

            if (!"http://localhost".equals(origin) && !"http://localhost:8080".equals(origin)
                    && !"https://localhost".equals(origin) && !"https://vybe.app".equals(origin)) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid origin: " + origin));
            }

            String publicKeyB64 = (String) response.get("publicKey");
            String publicKeyAlgorithm = (String) response.get("publicKeyAlgorithm");

            if (publicKeyB64 == null || publicKeyAlgorithm == null) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing public key data. Client must send decoded publicKey and publicKeyAlgorithm fields."));
            }

            credentials.put(credentialId, new CredentialEntry(
                    userOpt.get().getId().toString(),
                    credentialId,
                    publicKeyB64,
                    Integer.parseInt(publicKeyAlgorithm),
                    System.currentTimeMillis()
            ));

            return ResponseEntity.ok(Map.of("success", true, "data", Map.of(
                    "credentialId", credentialId,
                    "message", "Passkey registered."
            )));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Registration failed: " + e.getMessage()));
        }
    }

    @GetMapping("/login/begin")
    public ResponseEntity<?> beginLogin(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        byte[] challenge = generateChallenge();
        String challengeId = UUID.randomUUID().toString();

        challenges.put(challengeId, new ChallengeEntry(challenge, userOpt.get().getId().toString(), System.currentTimeMillis()));

        List<Map<String, Object>> allowCredentials = new ArrayList<>();
        for (var entry : credentials.values()) {
            if (entry.userId.equals(userOpt.get().getId().toString())) {
                allowCredentials.add(Map.of(
                        "type", "public-key",
                        "id", entry.credentialId,
                        "transports", List.of("internal")
                ));
            }
        }

        Map<String, Object> publicKey = new LinkedHashMap<>();
        publicKey.put("challenge", Base64.getUrlEncoder().withoutPadding().encodeToString(challenge));
        publicKey.put("challengeId", challengeId);
        publicKey.put("rpId", RP_ID);
        publicKey.put("timeout", 60000);
        publicKey.put("userVerification", "preferred");
        if (!allowCredentials.isEmpty()) {
            publicKey.put("allowCredentials", allowCredentials);
        }

        return ResponseEntity.ok(Map.of("success", true, "data", publicKey));
    }

    @PostMapping("/login/complete")
    public ResponseEntity<?> completeLogin(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String challengeId = (String) body.get("challengeId");
        ChallengeEntry entry = challenges.remove(challengeId);
        if (entry == null || !entry.userId.equals(userOpt.get().getId().toString())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid challenge."));
        }

        String credentialId = (String) body.get("id");
        CredentialEntry credEntry = credentials.get(credentialId);
        if (credEntry == null || !credEntry.userId.equals(userOpt.get().getId().toString())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Credential not found."));
        }

        try {
            String signature = (String) body.get("signature");
            String authenticatorData = (String) body.get("authenticatorData");
            String clientDataJSON = (String) body.get("clientDataJSON");

            if (signature == null || authenticatorData == null || clientDataJSON == null) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing assertion data."));
            }

            String decodedClientData = new String(Base64.getUrlDecoder().decode(clientDataJSON), StandardCharsets.UTF_8);
            @SuppressWarnings("unchecked")
            Map<String, Object> clientData = objectMapper.readValue(decodedClientData, Map.class);
            String clientChallenge = (String) clientData.get("challenge");

            String expectedChallenge = Base64.getUrlEncoder().withoutPadding().encodeToString(entry.challenge);
            if (!expectedChallenge.equals(clientChallenge)) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Challenge mismatch."));
            }

            byte[] pubKeyBytes = Base64.getDecoder().decode(credEntry.publicKeyB64);
            byte[] authDataBytes = Base64.getUrlDecoder().decode(authenticatorData);
            byte[] clientDataBytes = Base64.getUrlDecoder().decode(clientDataJSON);
            byte[] signatureBytes = Base64.getUrlDecoder().decode(signature);

            byte[] signedData = new byte[authDataBytes.length + 32 + clientDataBytes.length];
            System.arraycopy(authDataBytes, 0, signedData, 0, authDataBytes.length);
            byte[] clientDataHash = MessageDigest.getInstance("SHA-256").digest(clientDataBytes);
            System.arraycopy(clientDataHash, 0, signedData, authDataBytes.length, 32);

            try {
                Signature sig = Signature.getInstance("SHA256withECDSA");
                KeyFactory kf = KeyFactory.getInstance("EC");
                X509EncodedKeySpec keySpec = new X509EncodedKeySpec(pubKeyBytes);
                PublicKey pubKey = kf.generatePublic(keySpec);
                sig.initVerify(pubKey);
                sig.update(signedData);
                if (!sig.verify(signatureBytes)) {
                    return ResponseEntity.status(401).body(Map.of("success", false, "message", "Signature verification failed."));
                }
            } catch (Exception e) {
                return ResponseEntity.status(401).body(Map.of("success", false, "message", "Signature verification error: " + e.getMessage()));
            }

            return ResponseEntity.ok(Map.of("success", true, "data", Map.of(
                    "credentialId", credentialId,
                    "message", "Passkey authentication successful."
            )));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Authentication failed: " + e.getMessage()));
        }
    }

    private byte[] generateChallenge() {
        byte[] challenge = new byte[32];
        new SecureRandom().nextBytes(challenge);
        return challenge;
    }

    private record ChallengeEntry(byte[] challenge, String userId, long createdAt) {}
    private record CredentialEntry(String userId, String credentialId, String publicKeyB64, int algorithm, long createdAt) {}
}
