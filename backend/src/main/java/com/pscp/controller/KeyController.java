package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.pscp.dto.KeyBundleResponse;
import com.pscp.dto.KeyUploadRequest;
import com.pscp.entity.User;
import com.pscp.entity.UserKey;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserKeyRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.KeyCleanupService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Tag(name = "E2EE Keys", description = "End-to-end encryption key management")
@RestController
@RequestMapping("/api/keys")
public class KeyController {

    private static final Logger log = LoggerFactory.getLogger(KeyController.class);

    private final UserKeyRepository userKeyRepository;
    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final UserSessionExtractor sessionExtractor;
    private final KeyCleanupService keyCleanupService;
    private final ConcurrentHashMap<UUID, Object> prekeyLocks = new ConcurrentHashMap<>();

    public KeyController(UserKeyRepository userKeyRepository,
                         UserRepository userRepository,
                         DeviceRepository deviceRepository,
                         UserSessionExtractor sessionExtractor,
                         KeyCleanupService keyCleanupService) {
        this.userKeyRepository = userKeyRepository;
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.sessionExtractor = sessionExtractor;
        this.keyCleanupService = keyCleanupService;
    }

    @PostMapping("/upload")
    public ResponseEntity<?> uploadKeys(@RequestBody KeyUploadRequest body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        var devices = deviceRepository.findByUserIdOrderByCreatedAtDesc(user.getId());
        if (devices.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No device registered."));
        }

        var device = devices.get(0);
        var existing = userKeyRepository.findByUserIdAndDeviceId(user.getId(), device.getId());
        UserKey key = existing.isEmpty() ? new UserKey() : existing.get(0);
        key.setUser(user);
        key.setDevice(device);

        if (body.getIdentityPublicKey() != null) {
            key.setIdentityPublicKey(body.getIdentityPublicKey());
        }
        if (body.getIdentitySigningPublicKey() != null) {
            key.setIdentitySigningPublicKey(body.getIdentitySigningPublicKey());
        }
        if (body.getSignedPrekey() != null) {
            key.setSignedPrekey(body.getSignedPrekey());
        }
        if (body.getSignedPrekeySignature() != null) {
            key.setSignedPrekeySignature(body.getSignedPrekeySignature());
        }
        if (body.getOneTimePrekeys() != null) {
            // Frontend sends "keyId:publicKey" entries so the receiver can
            // identify which one-time pre-key was consumed (X3DH DH4 requires
            // the matching private key on the receiving side).
            // Dedupe by keyId and cap the list so a single row can never grow
            // without bound (KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE).
            key.setOneTimePrekeys(String.join(",", capOneTimePrekeys(body.getOneTimePrekeys())));
        }

        userKeyRepository.save(key);

        // Opportunistic pruning: drop stale rows from older devices of this
        // user so one-time pre-keys don't accumulate across devices.
        try {
            keyCleanupService.pruneForUser(user.getId());
        } catch (Exception e) {
            // Pruning is best-effort; never fail an upload because of it.
            log.warn("Key pruning after upload failed for user {}: {}", user.getId(), e.toString());
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Keys uploaded."));
    }

    /**
     * Deduplicate one-time pre-keys by keyId (the part before ':') and cap the
     * list to {@link KeyCleanupService#MAX_ONE_TIME_PREKEYS_PER_DEVICE} entries.
     * Order is preserved (FIFO consumption).
     */
    private java.util.List<String> capOneTimePrekeys(String[] oneTimePrekeys) {
        java.util.List<String> capped = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (String entry : oneTimePrekeys) {
            if (entry == null || entry.isBlank()) continue;
            String keyId = keyOf(entry);
            // Keep the first occurrence of each keyId; drop duplicates.
            if (seen.add(keyId)) {
                capped.add(entry);
                if (capped.size() >= KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE) {
                    break;
                }
            }
        }
        return capped;
    }

    private String keyOf(String entry) {
        int colon = entry.indexOf(':');
        return colon > 0 ? entry.substring(0, colon) : entry;
    }

    @GetMapping("/{userId}")
    public ResponseEntity<?> getKeyBundle(@PathVariable UUID userId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var targetOpt = userRepository.findById(userId);
        if (targetOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        var devices = deviceRepository.findByUserIdOrderByCreatedAtDesc(userId);
        if (devices.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "No keys available."));
        }

        var keys = userKeyRepository.findByUserIdAndDeviceId(userId, devices.get(0).getId());
        if (keys.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "No keys available."));
        }

        var key = keys.get(0);
        KeyBundleResponse bundle = new KeyBundleResponse();
        bundle.setIdentityPublicKey(key.getIdentityPublicKey());
        bundle.setIdentitySigningPublicKey(key.getIdentitySigningPublicKey());
        bundle.setSignedPrekey(key.getSignedPrekey());
        bundle.setSignedPrekeySignature(key.getSignedPrekeySignature());

        Object lock = prekeyLocks.computeIfAbsent(userId, k -> new Object());
        synchronized (lock) {
            key = userKeyRepository.findByUserIdAndDeviceId(userId, devices.get(0).getId()).get(0);
            String[] oneTimeKeys = key.getOneTimePrekeys() != null ? key.getOneTimePrekeys().split(",") : new String[0];
            if (oneTimeKeys.length > 0) {
                String first = oneTimeKeys[0];
                int colon = first.indexOf(':');
                if (colon > 0) {
                    bundle.setOneTimePrekeyId(first.substring(0, colon));
                    bundle.setOneTimePrekey(first.substring(colon + 1));
                } else {
                    // Legacy format (key only, no id)
                    bundle.setOneTimePrekey(first);
                }
                String remaining = String.join(",", java.util.Arrays.copyOfRange(oneTimeKeys, 1, oneTimeKeys.length));
                // Store null once the list is empty: "".split(",") yields [""]
                // (length 1), which would make /one-time/count report 1 for an
                // exhausted list instead of 0.
                key.setOneTimePrekeys(remaining.isEmpty() ? null : remaining);
                userKeyRepository.save(key);
            }
        }

        return ResponseEntity.ok(Map.of("success", true, "data", bundle));
    }

    @GetMapping("/one-time/count")
    public ResponseEntity<?> getOneTimePreKeyCount(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var devices = deviceRepository.findByUserIdOrderByCreatedAtDesc(userOpt.get().getId());
        if (devices.isEmpty()) {
            return ResponseEntity.ok(Map.of("success", true, "data", Map.of("count", 0)));
        }

        var keys = userKeyRepository.findByUserIdAndDeviceId(userOpt.get().getId(), devices.get(0).getId());
        if (keys.isEmpty()) {
            return ResponseEntity.ok(Map.of("success", true, "data", Map.of("count", 0)));
        }

        var key = keys.get(0);
        String oneTimePrekeys = key.getOneTimePrekeys();
        // Guard against empty strings: "".split(",") returns [""] (length 1).
        int count = (oneTimePrekeys == null || oneTimePrekeys.isBlank()) ? 0 : oneTimePrekeys.split(",").length;
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("count", count)));
    }

    @GetMapping("/{userId}/identity")
    public ResponseEntity<?> getIdentityKey(@PathVariable UUID userId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var targetOpt = userRepository.findById(userId);
        if (targetOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        var devices = deviceRepository.findByUserIdOrderByCreatedAtDesc(userId);
        if (devices.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "No keys available."));
        }

        var keys = userKeyRepository.findByUserIdAndDeviceId(userId, devices.get(0).getId());
        if (keys.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "No keys available."));
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of("userId", userId.toString(), "identityKey", keys.get(0).getIdentityPublicKey())
        ));
    }
}