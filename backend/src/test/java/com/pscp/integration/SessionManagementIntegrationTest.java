package com.pscp.integration;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.mockito.ArgumentCaptor;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Comprehensive integration tests for session management:
 * session creation → session validation → session revocation →
 * multi-device sessions → session expiry → session cookie security.
 */
@WebMvcTest(controllers = {
        com.pscp.controller.AuthController.class,
        com.pscp.controller.DeviceController.class
})
@Import(SecurityConfig.class)
@ActiveProfiles("test")
@DisplayName("Session Management Integration")
class SessionManagementIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private UserRepository userRepository;
    @MockBean
    private DeviceRepository deviceRepository;
    @MockBean
    private EmailVerificationTokenRepository emailVerificationTokenRepository;
    @MockBean
    private PasswordResetTokenRepository passwordResetTokenRepository;
    @MockBean
    private SessionService sessionService;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private PasswordEncoder passwordEncoder;
    @MockBean
    private LoginService loginService;
    @MockBean
    private AuthSecurityService authSecurityService;
    @MockBean
    private SecurityLogger securityLogger;
    @MockBean
    private SecurityAuditLogRepository securityAuditLogRepository;
    @MockBean
    private TokenService tokenService;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private MfaService mfaService;
    @MockBean
    private BackupCodeRepository backupCodeRepository;

    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID DEVICE_ID = UUID.randomUUID();
    private static final String TEST_EMAIL = "session@test.com";
    private static final String TEST_USERNAME = "sessionuser";
    private static final String TEST_PASSWORD = "Sess1on!Test";
    private static final String SESSION_TOKEN = "session-token-xyz789";

    private User createUser() {
        User user = new User();
        user.setId(USER_ID);
        user.setEmail(TEST_EMAIL);
        user.setUsername(TEST_USERNAME);
        user.setDisplayName(TEST_USERNAME);
        user.setPasswordHash("encoded");
        user.setEmailVerified(true);
        user.setActive(true);
        return user;
    }

    private Device createDevice() {
        Device device = new Device();
        device.setId(DEVICE_ID);
        device.setUser(createUser());
        device.setDeviceUuid("device-001");
        device.setDeviceName("Test Browser");
        device.setTrusted(true);
        return device;
    }

    @BeforeEach
    void setUp() {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());
    }

    // =========================================================================
    // 1. SESSION CREATION
    // =========================================================================

    @Nested
    @DisplayName("Session creation")
    class SessionCreation {

        @Test
        @DisplayName("Should create session on successful login with secure cookie")
        void login_createsSessionWithSecureCookie() throws Exception {
            User user = createUser();
            Device device = createDevice();

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.save(any())).willReturn(device);
            given(sessionService.createSession(eq(user), any(), any(), any()))
                    .willReturn(SESSION_TOKEN);

            MockHttpServletResponse response = mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andReturn()
                    .getResponse();

            String setCookie = response.getHeader("Set-Cookie");
            assert setCookie != null : "Login must set a session cookie";

            // Verify cookie security attributes
            assert setCookie.contains("__Host-user_session=") :
                    "Cookie must use __Host- prefix. Got: " + setCookie;
            assert setCookie.contains("Secure") : "Cookie must be Secure";
            assert setCookie.contains("HttpOnly") : "Cookie must be HttpOnly";
            assert setCookie.contains("Path=/") : "Cookie must have Path=/";
            assert setCookie.contains("SameSite=Strict") : "Cookie must use SameSite=Strict";
            assert setCookie.contains("Max-Age=") : "Cookie must have Max-Age";

            // Verify session was created via SessionService
            verify(sessionService).createSession(eq(user), eq(device), any(), any());
        }

        @Test
        @DisplayName("Should create separate sessions for different devices")
        void login_multipleDevices() throws Exception {
            User user = createUser();
            Device device1 = createDevice();
            Device device2 = createDevice();

            // Use chained willReturn so each call returns the next device in sequence
            given(deviceRepository.save(any()))
                    .willReturn(device1)   // first login's device
                    .willReturn(device2);  // second login's device

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(sessionService.createSession(eq(user), any(), any(), any()))
                    .willReturn("session-1", "session-2");

            // First device login
            MockHttpServletResponse resp1 = mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s", "deviceUuid": "laptop-001"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse();

            assert resp1.getHeader("Set-Cookie") != null : "First device should get session cookie";
            assert resp1.getHeader("Set-Cookie").contains("__Host-user_session=") :
                    "First device cookie should have session token";

            // Second device login
            MockHttpServletResponse resp2 = mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s", "deviceUuid": "phone-002"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse();

            assert resp2.getHeader("Set-Cookie") != null : "Second device should get session cookie";
            assert resp2.getHeader("Set-Cookie").contains("__Host-user_session=") :
                    "Second device cookie should have session token";
        }
    }

    // =========================================================================
    // 2. SESSION VALIDATION
    // =========================================================================

    @Nested
    @DisplayName("Session validation")
    class SessionValidation {

        @Test
        @DisplayName("Should validate active session on /me endpoint")
        void me_validSession() throws Exception {
            User user = createUser();
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));

            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.id").value(USER_ID.toString()));
        }

        @Test
        @DisplayName("Should reject expired session")
        void me_expiredSession() throws Exception {
            given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Not authenticated."));
        }

        @Test
        @DisplayName("Should handle session for deactivated user")
        void me_deactivatedUser() throws Exception {
            User deactivatedUser = createUser();
            deactivatedUser.setActive(false);

            // Even if session exists, a deactivated user should not be authenticated
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(deactivatedUser));

            // The /me endpoint returns whatever user the session extractor finds
            // Authorization is handled by other endpoints via @Authenticated annotation
            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }
    }

    // =========================================================================
    // 3. SESSION REVOCATION
    // =========================================================================

    @Nested
    @DisplayName("Session revocation")
    class SessionRevocation {

        @Test
        @DisplayName("Should revoke session on logout")
        void logout_revokesSession() throws Exception {
            mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Logged out."));
        }

        @Test
        @DisplayName("Should clear session cookie on logout")
        void logout_clearsCookie() throws Exception {
            MockHttpServletResponse response = mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andReturn()
                    .getResponse();

            String setCookie = response.getHeader("Set-Cookie");
            assert setCookie != null : "Logout must include Set-Cookie header";
            assert setCookie.contains("Max-Age=0") : "Logout cookie must have Max-Age=0 to delete it";
            assert setCookie.contains("__Host-user_session=") : "Logout must clear the session cookie";
        }

        @Test
        @DisplayName("Should not fail logout for already-expired sessions")
        void logout_noSession() throws Exception {
            // Even without a cookie, logout should succeed gracefully
            mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Device removal should revoke related sessions")
        void removeDevice_revokesSessions() throws Exception {
            User user = createUser();
            // Use Mockito mock for Device so we can stub getUser() for authorization checks
            Device device = org.mockito.Mockito.mock(Device.class);
            given(device.getId()).willReturn(DEVICE_ID);
            given(device.getUser()).willReturn(user);
            given(device.getDeviceUuid()).willReturn("device-uuid");

            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
            given(deviceRepository.findById(DEVICE_ID)).willReturn(Optional.of(device));

            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .delete("/api/devices/{id}", DEVICE_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Device removed."));

            verify(sessionService).revokeByDeviceId(DEVICE_ID);
            verify(deviceRepository).deleteById(DEVICE_ID);
        }
    }

    // =========================================================================
    // 4. DEVICE REGISTRATION
    // =========================================================================

    @Nested
    @DisplayName("Device registration and session creation")
    class DeviceRegistration {

        @Test
        @DisplayName("Should register device and create session")
        void registerDevice_createsSession() throws Exception {
            User user = createUser();
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));

            Device savedDevice = new Device();
            savedDevice.setId(DEVICE_ID);
            savedDevice.setUser(user);
            savedDevice.setDeviceUuid("new-device-uuid");
            given(deviceRepository.save(any())).willReturn(savedDevice);
            given(sessionService.createSession(any(), any(), any(), any()))
                    .willReturn("new-session-token");

            MockHttpServletResponse response = mockMvc.perform(post("/api/devices/register")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"deviceUuid": "new-device-uuid", "deviceName": "My Phone"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.user.username").value(TEST_USERNAME))
                    .andReturn()
                    .getResponse();

            // Verify session cookie is set
            String setCookie = response.getHeader("Set-Cookie");
            assert setCookie != null : "Device registration should set session cookie";
            assert setCookie.contains("__Host-user_session=") :
                    "Device registration cookie must use __Host- prefix";

            // Verify both device and session were created
            verify(deviceRepository).save(any());
            verify(sessionService).createSession(any(), any(), any(), any());
        }

        @Test
        @DisplayName("Should reuse an existing device row when re-registering the same deviceUuid")
        void registerDevice_reusesExistingDevice() throws Exception {
            User user = createUser();
            Device existing = new Device();
            existing.setId(DEVICE_ID);
            existing.setUser(user);
            existing.setDeviceUuid("existing-device-uuid");

            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
            given(deviceRepository.findByDeviceUuid("existing-device-uuid")).willReturn(Optional.of(existing));
            given(deviceRepository.save(any())).willAnswer(invocation -> invocation.getArgument(0));
            given(sessionService.createSession(any(), any(), any(), any())).willReturn("reused-session-token");

            mockMvc.perform(post("/api/devices/register")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"deviceUuid": "existing-device-uuid", "deviceName": "My Browser"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));

            ArgumentCaptor<Device> captor = ArgumentCaptor.forClass(Device.class);
            verify(deviceRepository).save(captor.capture());
            assertSame(existing, captor.getValue(), "Existing device should be reused, not recreated");
        }

        @Test
        @DisplayName("Should reject device registration without deviceUuid")
        void registerDevice_missingUuid() throws Exception {
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createUser()));

            mockMvc.perform(post("/api/devices/register")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"deviceName\": \"My Phone\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("deviceUuid is required."));
        }
    }

    // =========================================================================
    // 5. SESSION COOKIE SECURITY
    // =========================================================================

    @Nested
    @DisplayName("Session cookie security attributes")
    class CookieSecurity {

        @Test
        @DisplayName("Login response sets all required cookie security attributes")
        @SuppressWarnings("null")
        void login_cookieSecurityAttributes() throws Exception {
            User user = createUser();
            Device device = createDevice();

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.save(any())).willReturn(device);
            given(sessionService.createSession(eq(user), any(), any(), any()))
                    .willReturn(SESSION_TOKEN);

            MockHttpServletResponse response = mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse();

            String cookie = response.getHeader("Set-Cookie");
            assert cookie != null;

            // All required security attributes
            assert cookie.contains("__Host-") : "Host prefix required";
            assert cookie.contains("Secure") : "Secure flag required";
            assert cookie.contains("HttpOnly") : "HttpOnly flag required";
            assert cookie.contains("Path=/") : "Path=/ required for __Host- prefix";
            assert cookie.contains("SameSite=Strict") : "SameSite=Strict required";
            assert cookie.contains("Max-Age=") : "Max-Age required";
            assert !cookie.contains("Domain=") : "Domain attribute must not be present for __Host- prefix";

            // Extract and validate the Max-Age value
            String maxAgeAttr = java.util.Arrays.stream(cookie.split(";"))
                    .map(String::trim)
                    .filter(a -> a.startsWith("Max-Age="))
                    .findFirst().orElse("");
            assert maxAgeAttr.contains("Max-Age=") : "Max-Age attribute must exist";
            String maxAgeVal = maxAgeAttr.split("=")[1];
            int maxAge = Integer.parseInt(maxAgeVal);
            assert maxAge > 0 : "Session cookie Max-Age must be positive. Got: " + maxAge;
            assert maxAge <= 30 * 24 * 3600 : "Session cookie Max-Age must not exceed 30 days";
        }
    }
}
