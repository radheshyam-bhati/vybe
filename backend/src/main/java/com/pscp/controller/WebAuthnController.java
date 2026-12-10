package com.pscp.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.dto.UserDto;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.entity.WebAuthnCredential;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.WebAuthnCredentialRepository;
import com.pscp.service.SessionService;
import com.pscp.service.UserSessionExtractor;
import com.webauthn4j.WebAuthnManager;
import com.webauthn4j.converter.util.ObjectConverter;
import com.webauthn4j.credential.CredentialRecordImpl;
import com.webauthn4j.data.AuthenticationData;
import com.webauthn4j.data.AuthenticationParameters;
import com.webauthn4j.data.AuthenticatorTransport;
import com.webauthn4j.data.PublicKeyCredentialParameters;
import com.webauthn4j.data.PublicKeyCredentialType;
import com.webauthn4j.data.RegistrationData;
import com.webauthn4j.data.RegistrationParameters;
import com.webauthn4j.data.attestation.AttestationObject;
import com.webauthn4j.data.attestation.authenticator.AAGUID;
import com.webauthn4j.data.attestation.authenticator.AttestedCredentialData;
import com.webauthn4j.data.attestation.authenticator.AuthenticatorData;
import com.webauthn4j.data.attestation.authenticator.COSEKey;
import com.webauthn4j.data.attestation.statement.COSEAlgorithmIdentifier;
import com.webauthn4j.data.client.Origin;
import com.webauthn4j.data.client.challenge.DefaultChallenge;
import com.webauthn4j.server.ServerProperty;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/webauthn")
public class WebAuthnController {

    private static final Logger log = LoggerFactory.getLogger(WebAuthnController.class);

    private static final String SESSION_COOKIE = "__Host-user_session";
    private static final int COOKIE_MAX_AGE_DAYS = 30;
    private static final long CHALLENGE_TTL_MS = Duration.ofMinutes(5).toMillis();
    private static final int CHALLENGE_BYTES = 32;

    private static final List<PublicKeyCredentialParameters> PUB_KEY_CRED_PARAMS = List.of(
            new PublicKeyCredentialParameters(PublicKeyCredentialType.PUBLIC_KEY, COSEAlgorithmIdentifier.ES256),
            new PublicKeyCredentialParameters(PublicKeyCredentialType.PUBLIC_KEY, COSEAlgorithmIdentifier.RS256)
    );

    private final UserSessionExtractor sessionExtractor;
    private final WebAuthnCredentialRepository credentialRepository;
    private final DeviceRepository deviceRepository;
    private final SessionService sessionService;
    private final WebAuthnManager webAuthnManager = WebAuthnManager.createNonStrictWebAuthnManager();
    private final ObjectConverter objectConverter = new ObjectConverter();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, PendingChallenge> challenges = new ConcurrentHashMap<>();
    private final SecureRandom secureRandom = new SecureRandom();

    private final String rpId;
    private final String rpName;
    private final Set<Origin> allowedOrigins;

    public WebAuthnController(UserSessionExtractor sessionExtractor,
                              WebAuthnCredentialRepository credentialRepository,
                              DeviceRepository deviceRepository,
                              SessionService sessionService,
                              @Value("${vybe.webauthn.rp-id:localhost}") String rpId,
                              @Value("${vybe.webauthn.rp-name:Vybe}") String rpName,
                              @Value("${vybe.webauthn.allowed-origins:}") String allowedOrigins) {
        this.sessionExtractor = sessionExtractor;
        this.credentialRepository = credentialRepository;
        this.deviceRepository = deviceRepository;
        this.sessionService = sessionService;
        this.rpId = rpId;
        this.rpName = rpName;
        this.allowedOrigins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(Origin::new)
                .collect(Collectors.toSet());
    }

    // ── Registration (authenticated) ─────────────────────────────────────────

    @GetMapping("/register/begin")
    public ResponseEntity<?> beginRegistration(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        User user = userOpt.get();

        byte[] challenge = generateChallenge();
        String challengeId = UUID.randomUUID().toString();
        challenges.put(challengeId, new PendingChallenge(challenge, user.getId(), Instant.now()));

        List<Map<String, Object>> excludeCredentials = credentialRepository
                .findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(c -> Map.<String, Object>of(
                        "type", "public-key",
                        "id", b64url(c.getCredentialId())))
                .collect(Collectors.toList());

        Map<String, Object> publicKey = new LinkedHashMap<>();
        publicKey.put("challenge", b64url(challenge));
        publicKey.put("rp", Map.of("id", rpId, "name", rpName));
        publicKey.put("user", Map.of(
                "id", b64url(user.getId().toString().getBytes(StandardCharsets.UTF_8)),
                "name", user.getUsername(),
                "displayName", user.getDisplayName() != null ? user.getDisplayName() : user.getUsername()));
        publicKey.put("pubKeyCredParams", List.of(
                Map.of("type", "public-key", "alg", -7),
                Map.of("type", "public-key", "alg", -257)));
        publicKey.put("authenticatorSelection", Map.of(
                "residentKey", "required",
                "userVerification", "preferred"));
        publicKey.put("attestation", "none");
        publicKey.put("timeout", 60000);
        if (!excludeCredentials.isEmpty()) {
            publicKey.put("excludeCredentials", excludeCredentials);
        }

        return ResponseEntity.ok(Map.of("success", true,
                "data", Map.of("publicKey", publicKey, "challengeId", challengeId)));
    }

    @PostMapping("/register/complete")
    @Transactional
    public ResponseEntity<?> completeRegistration(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        User user = userOpt.get();

        PendingChallenge pending = consumeChallenge((String) body.get("challengeId"));
        if (pending == null || pending.userId() == null || !pending.userId().equals(user.getId())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid or expired challenge."));
        }

        String credentialJson = credentialJson(body);
        if (credentialJson == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing credential data."));
        }

        try {
            RegistrationData registrationData = webAuthnManager.parseRegistrationResponseJSON(credentialJson);
            RegistrationParameters params = new RegistrationParameters(
                    serverProperty(pending.challenge()), PUB_KEY_CRED_PARAMS, false, true);
            webAuthnManager.verify(registrationData, params);

            AttestationObject attestationObject = registrationData.getAttestationObject();
            AuthenticatorData<?> authenticatorData = attestationObject.getAuthenticatorData();
            AttestedCredentialData attested = authenticatorData.getAttestedCredentialData();
            byte[] credentialId = attested.getCredentialId();

            if (credentialRepository.existsByCredentialId(credentialId)) {
                return ResponseEntity.status(409).body(Map.of("success", false, "message", "This passkey is already registered."));
            }

            WebAuthnCredential credential = new WebAuthnCredential();
            credential.setUser(user);
            credential.setCredentialId(credentialId);
            AAGUID aaguid = attested.getAaguid();
            credential.setAaguid(aaguid != null ? aaguid.getBytes() : null);
            COSEKey coseKey = attested.getCOSEKey();
            credential.setPublicKeyCose(objectConverter.getCborConverter().writeValueAsBytes(coseKey));
            credential.setSignCount(authenticatorData.getSignCount());
            credential.setTransports(registrationData.getTransports() == null ? null
                    : registrationData.getTransports().stream()
                            .map(AuthenticatorTransport::getValue)
                            .collect(Collectors.joining(",")));
            credential.setUvInitialized(authenticatorData.isFlagUV());
            credential.setBackupEligible(authenticatorData.isFlagBE());
            credential.setBackedUp(authenticatorData.isFlagBS());
            credentialRepository.save(credential);

            log.info("Passkey registered for user {}", user.getId());
            return ResponseEntity.ok(Map.of("success", true, "data", Map.of(
                    "id", credential.getId().toString(),
                    "message", "Passkey registered.")));
        } catch (Exception e) {
            log.warn("Passkey registration failed for user {}: {}", user.getId(), e.getMessage());
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Passkey registration failed: " + e.getMessage()));
        }
    }

    // ── Credential management (authenticated) ───────────────────────────────

    @GetMapping("/credentials")
    @Transactional(readOnly = true)
    public ResponseEntity<?> listCredentials(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        var list = credentialRepository.findByUserIdOrderByCreatedAtDesc(userOpt.get().getId()).stream()
                .map(c -> {
                    Map<String, Object> m = new LinkedHashMap<String, Object>();
                    m.put("id", c.getId().toString());
                    m.put("nickname", c.getNickname());
                    m.put("transports", c.getTransports());
                    m.put("backedUp", c.getBackedUp());
                    m.put("createdAt", c.getCreatedAt());
                    m.put("lastUsedAt", c.getLastUsedAt());
                    return m;
                })
                .toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @DeleteMapping("/credentials/{id}")
    @Transactional
    public ResponseEntity<?> deleteCredential(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        credentialRepository.deleteByIdAndUserId(id, userOpt.get().getId());
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("message", "Passkey removed.")));
    }

    // ── Authentication (public, discoverable credential flow) ───────────────

    @GetMapping("/login/begin")
    public ResponseEntity<?> beginLogin() {
        byte[] challenge = generateChallenge();
        String challengeId = UUID.randomUUID().toString();
        challenges.put(challengeId, new PendingChallenge(challenge, null, Instant.now()));

        Map<String, Object> publicKey = new LinkedHashMap<>();
        publicKey.put("challenge", b64url(challenge));
        publicKey.put("rpId", rpId);
        publicKey.put("timeout", 60000);
        publicKey.put("userVerification", "preferred");

        return ResponseEntity.ok(Map.of("success", true,
                "data", Map.of("publicKey", publicKey, "challengeId", challengeId)));
    }

    @PostMapping("/login/complete")
    @Transactional
    public ResponseEntity<?> completeLogin(@RequestBody Map<String, Object> body, HttpServletRequest httpRequest) {
        PendingChallenge pending = consumeChallenge((String) body.get("challengeId"));
        if (pending == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid or expired challenge."));
        }

        String assertionJson = credentialJson(body);
        if (assertionJson == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing credential data."));
        }

        try {
            AuthenticationData authenticationData = webAuthnManager.parseAuthenticationResponseJSON(assertionJson);
            byte[] credentialId = authenticationData.getCredentialId();
            if (credentialId == null || credentialId.length == 0) {
                credentialId = credentialIdFromJson(assertionJson);
            }
            if (credentialId == null) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Credential ID missing."));
            }

            Optional<WebAuthnCredential> credOpt = credentialRepository.findByCredentialId(credentialId);
            if (credOpt.isEmpty()) {
                return ResponseEntity.status(401).body(Map.of("success", false, "message", "Unknown passkey."));
            }
            WebAuthnCredential credential = credOpt.get();
            User user = credential.getUser();
            if (user == null || !user.isActive()) {
                return ResponseEntity.status(401).body(Map.of("success", false, "message", "Account is not active."));
            }

            CredentialRecordImpl credentialRecord = toCredentialRecord(credential);
            AuthenticationParameters params = new AuthenticationParameters(
                    serverProperty(pending.challenge()), credentialRecord, null, false, true);
            AuthenticationData verified = webAuthnManager.verifyAuthenticationResponseJSON(assertionJson, params);

            long newSignCount = verified.getAuthenticatorData().getSignCount();
            credential.setSignCount(newSignCount);
            credential.setLastUsedAt(Instant.now());
            credentialRepository.save(credential);

            Device device = resolveDevice(user, body, httpRequest);
            String rawToken = sessionService.createSession(user, device,
                    httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"));

            ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                    .httpOnly(true)
                    .secure(true)
                    .path("/")
                    .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                    .sameSite("Strict")
                    .build();

            log.info("Passkey login for user {}", user.getId());
            return ResponseEntity.ok()
                    .header(HttpHeaders.SET_COOKIE, cookie.toString())
                    .body(Map.of("success", true, "data", Map.of(
                            "user", UserDto.fromEntity(user),
                            "deviceUuid", device.getDeviceUuid())));
        } catch (Exception e) {
            log.warn("Passkey authentication failed: {}", e.getMessage());
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Passkey authentication failed: " + e.getMessage()));
        }
    }

    // ── Internals ────────────────────────────────────────────────────────────

    private ServerProperty serverProperty(byte[] challenge) {
        ServerProperty.Builder builder = ServerProperty.builder()
                .rpId(rpId)
                .challenge(new DefaultChallenge(challenge));
        if (allowedOrigins.isEmpty()) {
            builder.originPredicate(origin -> true);
        } else {
            builder.originPredicate(allowedOrigins::contains);
        }
        return builder.build();
    }

    private CredentialRecordImpl toCredentialRecord(WebAuthnCredential credential) {
        COSEKey coseKey = objectConverter.getCborConverter()
                .readValue(credential.getPublicKeyCose(), COSEKey.class);
        AttestedCredentialData attested = new AttestedCredentialData(
                credential.getAaguid() != null ? new AAGUID(credential.getAaguid()) : AAGUID.NULL,
                credential.getCredentialId(),
                coseKey);
        Set<AuthenticatorTransport> transports = credential.getTransports() == null ? null
                : Arrays.stream(credential.getTransports().split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .map(AuthenticatorTransport::create)
                        .collect(Collectors.toSet());
        return new CredentialRecordImpl(
                null,
                credential.getUvInitialized(),
                credential.getBackupEligible(),
                credential.getBackedUp(),
                credential.getSignCount(),
                attested,
                null,
                null,
                null,
                transports);
    }

    private Device resolveDevice(User user, Map<String, Object> body, HttpServletRequest httpRequest) {
        String deviceUuid = body.get("deviceUuid") instanceof String s && !s.isBlank() ? s : null;
        if (deviceUuid != null) {
            var existing = deviceRepository.findByDeviceUuid(deviceUuid);
            if (existing.isPresent()) {
                Device dev = existing.get();
                dev.setUser(user);
                dev.setLastSeen(Instant.now());
                return deviceRepository.save(dev);
            }
        }
        Device device = new Device();
        device.setUser(user);
        device.setDeviceUuid(deviceUuid != null ? deviceUuid : UUID.randomUUID().toString());
        device.setDeviceName("Passkey Login");
        if (body.get("browserInfo") instanceof Map<?, ?> bi) {
            if (bi.get("browserName") instanceof String bn) device.setBrowserName(bn);
            if (bi.get("browserVersion") instanceof String bv) device.setBrowserVersion(bv);
            if (bi.get("os") instanceof String os) device.setOperatingSystem(os);
        }
        return deviceRepository.save(device);
    }

    private String credentialJson(Map<String, Object> body) {
        Object credential = body.get("credential");
        if (credential instanceof String s && !s.isBlank()) {
            return s;
        }
        if (credential != null) {
            try {
                return objectMapper.writeValueAsString(credential);
            } catch (Exception e) {
                return null;
            }
        }
        // Also accept the raw PublicKeyCredentialJSON fields at top level
        if (body.get("rawId") != null || body.get("attestationObject") != null
                || (body.get("response") instanceof Map<?, ?> r
                    && (r.get("attestationObject") != null || r.get("authenticatorData") != null))) {
            try {
                return objectMapper.writeValueAsString(body);
            } catch (Exception e) {
                return null;
            }
        }
        return null;
    }

    private byte[] credentialIdFromJson(String json) {
        try {
            Map<?, ?> root = objectMapper.readValue(json, Map.class);
            Object id = root.get("id");
            if (id instanceof String s) {
                return Base64.getUrlDecoder().decode(s);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private PendingChallenge consumeChallenge(String challengeId) {
        if (challengeId == null) return null;
        PendingChallenge pending = challenges.remove(challengeId);
        if (pending == null || pending.createdAt().plusMillis(CHALLENGE_TTL_MS).isBefore(Instant.now())) {
            return null;
        }
        return pending;
    }

    private byte[] generateChallenge() {
        byte[] challenge = new byte[CHALLENGE_BYTES];
        secureRandom.nextBytes(challenge);
        return challenge;
    }

    private static String b64url(byte[] data) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private record PendingChallenge(byte[] challenge, UUID userId, Instant createdAt) {}
}
