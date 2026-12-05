package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.entity.UserKey;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserKeyRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.KeyCleanupService;
import com.pscp.service.UserSessionExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = KeyController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class KeyControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private UserKeyRepository userKeyRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private DeviceRepository deviceRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private KeyCleanupService keyCleanupService;

    private final UUID userId = UUID.randomUUID();
    private final UUID targetId = UUID.randomUUID();
    private final UUID deviceId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        return user;
    }

    private Device createMockDevice() {
        Device device = new Device();
        device.setId(deviceId);
        device.setUser(createMockUser());
        device.setDeviceUuid("uuid");
        return device;
    }

    @Test
    void uploadKeys_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(deviceRepository.findByUserIdOrderByCreatedAtDesc(any())).willReturn(List.of(createMockDevice()));
        given(userKeyRepository.findByUserIdAndDeviceId(any(), any())).willReturn(List.of());

        mockMvc.perform(post("/api/keys/upload")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"identityPublicKey": "key123", "signedPrekey": "prekey", \
                                "signedPrekeySignature": "sig", "oneTimePrekeys": ["k1", "k2"]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Keys uploaded."));
    }

    @Test
    void uploadKeys_capsAndDedupesOneTimePrekeys() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(deviceRepository.findByUserIdOrderByCreatedAtDesc(any())).willReturn(List.of(createMockDevice()));
        given(userKeyRepository.findByUserIdAndDeviceId(any(), any())).willReturn(List.of());

        // 120 entries incl. a duplicated keyId ("dup") — must be capped to
        // MAX_ONE_TIME_PREKEYS_PER_DEVICE and deduplicated.
        StringBuilder body = new StringBuilder("{\"oneTimePrekeys\": [");
        for (int i = 0; i < 120; i++) {
            if (i > 0) body.append(',');
            body.append("\"k").append(i).append(":pub").append(i).append('\"');
        }
        body.append(",\"dup:pubdup\",\"dup:pubdup2\"]}");

        mockMvc.perform(post("/api/keys/upload")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        ArgumentCaptor<UserKey> captor = ArgumentCaptor.forClass(UserKey.class);
        org.mockito.Mockito.verify(userKeyRepository).save(captor.capture());
        String stored = captor.getValue().getOneTimePrekeys();
        long distinctIds = java.util.Arrays.stream(stored.split(","))
                .map(e -> e.substring(0, e.indexOf(':')))
                .distinct().count();
        assertEquals(KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE, stored.split(",").length);
        assertEquals(stored.split(",").length, distinctIds);
        org.mockito.Mockito.verify(keyCleanupService).pruneForUser(userId);
    }

    @Test
    void uploadKeys_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/keys/upload")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identityPublicKey\": \"key123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void getKeyBundle_success_returns200() throws Exception {
        User target = new User();
        target.setId(targetId);

        Device targetDevice = new Device();
        targetDevice.setId(UUID.randomUUID());
        targetDevice.setUser(target);

        UserKey key = new UserKey();
        key.setIdentityPublicKey("identity-key");
        key.setSignedPrekey("signed-prekey");
        key.setSignedPrekeySignature("sig");
        key.setOneTimePrekeys("prekey1,prekey2");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(userRepository.findById(any())).willReturn(Optional.of(target));
        given(deviceRepository.findByUserIdOrderByCreatedAtDesc(any())).willReturn(List.of(targetDevice));
        given(userKeyRepository.findByUserIdAndDeviceId(any(), any())).willReturn(List.of(key));

        mockMvc.perform(get("/api/keys/{userId}", targetId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.identityPublicKey").value("identity-key"));
    }

    @Test
    void getKeyBundle_userNotFound_returns404() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(userRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/keys/{userId}", targetId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void getPrekeys_success_returns200() throws Exception {
        User target = new User();
        target.setId(targetId);

        Device targetDevice = new Device();
        targetDevice.setId(UUID.randomUUID());
        targetDevice.setUser(target);

        UserKey key = new UserKey();
        key.setIdentityPublicKey("identity-key");
        key.setOneTimePrekeys("prekey1,prekey2");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(userRepository.findById(any())).willReturn(Optional.of(target));
        given(deviceRepository.findByUserIdOrderByCreatedAtDesc(any())).willReturn(List.of(targetDevice));
        given(userKeyRepository.findByUserIdAndDeviceId(any(), any())).willReturn(List.of(key));

        mockMvc.perform(get("/api/keys/{userId}/identity", targetId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.identityKey").value("identity-key"));
    }
}
