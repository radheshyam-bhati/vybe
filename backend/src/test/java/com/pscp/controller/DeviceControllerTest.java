package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.repository.DeviceRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.SessionService;
import com.pscp.service.UserSessionExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = DeviceController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class DeviceControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private DeviceRepository deviceRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private SessionService sessionService;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID deviceId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        return user;
    }

    private Device createMockDevice() {
        User user = createMockUser();
        Device device = org.mockito.Mockito.mock(Device.class);
        given(device.getId()).willReturn(deviceId);
        given(device.getUser()).willReturn(user);
        given(device.getDeviceUuid()).willReturn("device-uuid");
        given(device.getDeviceName()).willReturn("Test Device");
        given(device.getCreatedAt()).willReturn(java.time.Instant.now());
        given(device.isTrusted()).willReturn(true);
        return device;
    }

    @Test
    void registerDevice_success_returns200() throws Exception {
        User user = createMockUser();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        Device device = createMockDevice();
        given(deviceRepository.save(any())).willReturn(device);
        given(sessionService.createSession(any(), any(), any(), any())).willReturn("session-token");

        mockMvc.perform(post("/api/devices/register")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceUuid\": \"uuid\", \"deviceName\": \"My Phone\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.user.username").value("testuser"));
    }

    @Test
    void registerDevice_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/devices/register")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceUuid\": \"uuid\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void listDevices_success_returns200() throws Exception {
        User user = createMockUser();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        Device device = createMockDevice();
        given(deviceRepository.findByUserId(any())).willReturn(List.of(device));

        mockMvc.perform(get("/api/devices"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void renameDevice_success_returns200() throws Exception {
        Device device = createMockDevice();
        given(device.getId()).willReturn(deviceId);
        given(device.getUser()).willReturn(createMockUser());
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(deviceRepository.findById(any())).willReturn(Optional.of(device));

        mockMvc.perform(put("/api/devices/{id}", deviceId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceName\": \"New Name\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Device renamed."));
    }

    @Test
    void removeDevice_success_returns200() throws Exception {
        Device device = createMockDevice();
        given(device.getId()).willReturn(deviceId);
        given(device.getUser()).willReturn(createMockUser());
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(deviceRepository.findById(any())).willReturn(Optional.of(device));

        mockMvc.perform(delete("/api/devices/{id}", deviceId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Device removed."));
    }

    @Test
    void revokeOtherDevices_success_returns200() throws Exception {
        User user = createMockUser();
        Device current = createMockDevice();
        given(current.getDeviceUuid()).willReturn("current-uuid");

        Device other = org.mockito.Mockito.mock(Device.class);
        UUID otherId = UUID.randomUUID();
        given(other.getId()).willReturn(otherId);
        given(other.getDeviceUuid()).willReturn("other-uuid");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(deviceRepository.findByUserId(userId)).willReturn(List.of(current, other));

        mockMvc.perform(post("/api/devices/revoke-others")
                        .with(csrf())
                        .header("X-Device-Uuid", "current-uuid"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.revokedCount").value(1));
    }
}
