package com.pscp.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.dto.KeyUploadRequest;
import com.pscp.dto.LoginRequest;
import com.pscp.dto.SignupRequest;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.entity.UserKey;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserKeyRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.KeyCleanupService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.fail;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end integration test for the E2EE key lifecycle against a real
 * PostgreSQL database ({@code test-pg} profile → local {@code vybe_test} DB):
 *
 * <ol>
 *   <li><b>Upload</b> — {@code POST /api/keys/upload} persists identity keys,
 *       signed pre-key and one-time pre-keys for the caller's newest device.</li>
 *   <li><b>Prune</b> — the opportunistic server-side cleanup deletes stale
 *       device rows (only the newest device's keys are ever served) and trims
 *       oversized one-time pre-key lists to
 *       {@link KeyCleanupService#MAX_ONE_TIME_PREKEYS_PER_DEVICE}.</li>
 *   <li><b>Bundle fetch</b> — {@code GET /api/keys/{userId}} serves the bundle
 *       and consumes one-time pre-keys FIFO, exactly like an X3DH initiator
 *       fetching a recipient's bundle would.</li>
 * </ol>
 *
 * <p>Authentication goes through the real HTTP stack (signup → login → session
 * cookie), so this exercises the actual SecurityConfig, CSRF protection and
 * {@code UserSessionExtractor} against committed database rows. The class is
 * {@code @Transactional} so each test rolls back and leaves {@code vybe_test}
 * clean.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({ "test", "test-pg" })
@Transactional
@DisplayName("E2EE key lifecycle (real PostgreSQL)")
class KeyLifecycleIntegrationTest {

    private static final String PASSWORD = "Str0ng!Passw0rd1";
    private static final String SESSION_COOKIE = "__Host-user_session";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private DeviceRepository deviceRepository;

    @Autowired
    private UserKeyRepository userKeyRepository;

    @Autowired
    private KeyCleanupService keyCleanupService;

    private record AuthSession(String token, UUID userId) {
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    /** Register a new user and log in on a fresh device. */
    private AuthSession signupAndLogin(String deviceUuid) throws Exception {
        String suffix = uniqueSuffix();

        SignupRequest signup = new SignupRequest();
        signup.setEmail("keys_" + suffix + "@vybe.test");
        signup.setUsername("keys_" + suffix);
        signup.setPassword(PASSWORD);
        signup.setDisplayName("Key Tester");

        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(signup)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true));

        String token = login("keys_" + suffix + "@vybe.test", PASSWORD, deviceUuid);
        User user = userRepository.findByEmail("keys_" + suffix + "@vybe.test").orElseThrow();
        return new AuthSession(token, user.getId());
    }

    /** Log in with the given deviceUuid and return the session cookie token. */
    private String login(String login, String password, String deviceUuid) throws Exception {
        LoginRequest request = new LoginRequest();
        request.setLogin(login);
        request.setPassword(password);
        request.setDeviceUuid(deviceUuid);
        request.setRememberDevice(true);

        MockHttpServletResponse response = mockMvc.perform(post("/api/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.deviceUuid").value(deviceUuid))
                .andReturn()
                .getResponse();

        return sessionToken(response);
    }

    /** Upload a full key set (identity keys, signed pre-key, one-time pre-keys). */
    private void uploadKeys(AuthSession session, String[] oneTimePrekeys,
                            String identity, String identitySigning,
                            String signedPrekey, String signature) throws Exception {
        KeyUploadRequest request = new KeyUploadRequest();
        request.setIdentityPublicKey(identity);
        request.setIdentitySigningPublicKey(identitySigning);
        request.setSignedPrekey(signedPrekey);
        request.setSignedPrekeySignature(signature);
        request.setOneTimePrekeys(oneTimePrekeys);

        mockMvc.perform(post("/api/keys/upload")
                        .with(csrf())
                        .cookie(sessionCookie(session.token()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    /** Number of one-time pre-keys remaining for the caller's newest device. */
    private int oneTimeCount(AuthSession session) throws Exception {
        String body = mockMvc.perform(get("/api/keys/one-time/count")
                        .cookie(sessionCookie(session.token())))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        JsonNode node = objectMapper.readTree(body);
        return node.path("data").path("count").asInt();
    }

    private Cookie sessionCookie(String token) {
        Cookie cookie = new Cookie(SESSION_COOKIE, token);
        cookie.setPath("/");
        return cookie;
    }

    private String sessionToken(MockHttpServletResponse response) {
        for (String setCookie : response.getHeaders("Set-Cookie")) {
            if (setCookie.startsWith(SESSION_COOKIE + "=")) {
                return setCookie.substring((SESSION_COOKIE + "=").length(), setCookie.indexOf(';'));
            }
        }
        fail("No session cookie in Set-Cookie headers: " + response.getHeaders("Set-Cookie"));
        return null;
    }

    private String uniqueSuffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private String[] opks(int count, String prefix) {
        String[] keys = new String[count];
        for (int i = 0; i < count; i++) {
            keys[i] = prefix + "-" + i + ":pub" + prefix + i;
        }
        return keys;
    }

    // ---------------------------------------------------------------------
    // 1. Upload → bundle fetch → FIFO consumption
    // ---------------------------------------------------------------------

    @Test
    @DisplayName("Full lifecycle: upload → bundle fetch pops one-time pre-keys FIFO → count decrements")
    void uploadFetchConsumeLifecycle() throws Exception {
        AuthSession session = signupAndLogin("dev-main");

        uploadKeys(session,
                new String[]{ "k-0:pubk0", "k-1:pubk1", "k-2:pubk2" },
                "id-main", "idsig-main", "signed-main", "sig-main");

        // All three one-time pre-keys are stored.
        assertEquals(3, oneTimeCount(session));

        // First bundle fetch consumes k-0 (FIFO) and serves the identity keys.
        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.identityPublicKey").value("id-main"))
                .andExpect(jsonPath("$.data.identitySigningPublicKey").value("idsig-main"))
                .andExpect(jsonPath("$.data.signedPrekey").value("signed-main"))
                .andExpect(jsonPath("$.data.signedPrekeySignature").value("sig-main"))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("k-0"))
                .andExpect(jsonPath("$.data.oneTimePrekey").value("pubk0"));
        assertEquals(2, oneTimeCount(session));

        // Second fetch consumes k-1.
        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("k-1"))
                .andExpect(jsonPath("$.data.oneTimePrekey").value("pubk1"));
        assertEquals(1, oneTimeCount(session));

        // Third fetch consumes k-2; the list is now empty.
        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("k-2"));
        assertEquals(0, oneTimeCount(session));

        // The identity keys survive consumption: a fourth fetch still serves
        // the bundle, just without any one-time pre-key left.
        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.identityPublicKey").value("id-main"))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").doesNotExist());
    }

    // ---------------------------------------------------------------------
    // 2. Upload deduplication by keyId
    // ---------------------------------------------------------------------

    @Test
    @DisplayName("Upload dedupes one-time pre-keys by keyId (first occurrence wins)")
    void uploadDeduplicatesByKeyId() throws Exception {
        AuthSession session = signupAndLogin("dev-dedupe");

        uploadKeys(session,
                new String[]{ "dup-1:pubA", "dup-1:pubB", "uniq-2:pubC" },
                "id-dedupe", "idsig", "signed", "sig");

        // dup-1 appears twice but counts once.
        assertEquals(2, oneTimeCount(session));

        // The first occurrence of dup-1 is served (receiver keeps its private
        // key, so a later duplicate with a different public value is dropped).
        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("dup-1"))
                .andExpect(jsonPath("$.data.oneTimePrekey").value("pubA"));
        assertEquals(1, oneTimeCount(session));

        mockMvc.perform(get("/api/keys/{userId}", session.userId())
                        .cookie(sessionCookie(session.token())))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("uniq-2"))
                .andExpect(jsonPath("$.data.oneTimePrekey").value("pubC"));
    }

    // ---------------------------------------------------------------------
    // 3. Pruning: stale device rows
    // ---------------------------------------------------------------------

    @Test
    @DisplayName("Prune deletes stale device key rows so bundles only serve the newest device")
    void pruneRemovesStaleDeviceRows() throws Exception {
        String suffix = uniqueSuffix();
        String email = "keys_" + suffix + "@vybe.test";
        String username = "keys_" + suffix;

        SignupRequest signup = new SignupRequest();
        signup.setEmail(email);
        signup.setUsername(username);
        signup.setPassword(PASSWORD);
        signup.setDisplayName("Key Tester");

        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(signup)))
                .andExpect(status().isCreated());

        User user = userRepository.findByEmail(email).orElseThrow();

        // A stale device (older than any device the login below creates) with
        // its own full key row — the exact dead weight pruning must remove.
        Device staleDevice = new Device();
        staleDevice.setUser(user);
        staleDevice.setDeviceUuid("stale-" + suffix);
        staleDevice.setDeviceName("Old Device");
        staleDevice.setTrusted(false);
        staleDevice = deviceRepository.save(staleDevice);

        UserKey staleRow = new UserKey();
        staleRow.setUser(user);
        staleRow.setDevice(staleDevice);
        staleRow.setIdentityPublicKey("stale-identity");
        staleRow.setOneTimePrekeys("stale-0:stalePub0,stale-1:stalePub1");
        userKeyRepository.save(staleRow);

        // Logging in on a new device makes it the newest device.
        String token = login(email, PASSWORD, "dev-new-" + suffix);
        AuthSession session = new AuthSession(token, user.getId());

        // Uploading on the newest device triggers the opportunistic prune,
        // which must delete the stale device's row.
        uploadKeys(session, new String[]{ "new-0:newPub0" },
                "new-identity", "new-idsig", "new-signed", "new-sig");

        List<UserKey> rows = userKeyRepository.findByUserId(user.getId());
        assertEquals(1, rows.size(), "Stale device key row should have been pruned");
        assertEquals("new-identity", rows.get(0).getIdentityPublicKey());
        assertNotEquals(staleDevice.getId(), rows.get(0).getDevice().getId(),
                "Surviving row must belong to the newest device, not the stale one");

        // The bundle endpoint serves the newest device's keys.
        mockMvc.perform(get("/api/keys/{userId}", user.getId())
                        .cookie(sessionCookie(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.identityPublicKey").value("new-identity"))
                .andExpect(jsonPath("$.data.oneTimePrekeyId").value("new-0"));
    }

    // ---------------------------------------------------------------------
    // 4. Pruning: oversized one-time pre-key lists
    // ---------------------------------------------------------------------

    @Test
    @DisplayName("Upload caps OPK lists and prune trims oversized lists to the maximum")
    void uploadCapAndPruneTrim() throws Exception {
        AuthSession session = signupAndLogin("dev-trim");

        // Uploading more than the max is capped at upload time.
        uploadKeys(session, opks(120, "x"), "id-trim", "idsig", "signed", "sig");
        assertEquals(KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE, oneTimeCount(session));

        // Simulate a legacy/oversized row: 150 entries written straight to the DB.
        UserKey row = userKeyRepository.findByUserId(session.userId()).get(0);
        row.setOneTimePrekeys(String.join(",", opks(150, "y")));
        userKeyRepository.saveAndFlush(row);

        // The opportunistic prune trims it back to the maximum.
        keyCleanupService.pruneForUser(session.userId());
        UserKey after = userKeyRepository.findByUserId(session.userId()).get(0);
        assertEquals(KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE,
                after.getOneTimePrekeys().split(",").length);

        // The full periodic sweep keeps valid rows intact.
        keyCleanupService.pruneStaleKeys();
        UserKey swept = userKeyRepository.findByUserId(session.userId()).get(0);
        assertEquals(KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE,
                swept.getOneTimePrekeys().split(",").length);
    }
}
