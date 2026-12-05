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
import org.springframework.test.web.servlet.ResultActions;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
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
 * Comprehensive integration tests for the full authentication flow:
 * signup → email verification → login → session validation → logout → re-auth.
 *
 * These tests use @WebMvcTest with mocked dependencies to verify
 * the complete request/response lifecycle for auth operations.
 */
@WebMvcTest(controllers = com.pscp.controller.AuthController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
@DisplayName("Auth Flow Integration")
class AuthFlowIntegrationTest {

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

    private static final String TEST_EMAIL = "alice@example.com";
    private static final String TEST_USERNAME = "alice";
    private static final String TEST_PASSWORD = "Str0ng!Passw0rd";
    private static final UUID TEST_USER_ID = UUID.randomUUID();
    private static final String TEST_SESSION_TOKEN = "session-token-abc123";

    private User createVerifiedUser() {
        User user = new User();
        user.setId(TEST_USER_ID);
        user.setEmail(TEST_EMAIL);
        user.setUsername(TEST_USERNAME);
        user.setDisplayName(TEST_USERNAME);
        user.setPasswordHash("$2a$12$encodedhash");
        user.setEmailVerified(true);
        user.setActive(true);
        return user;
    }

    private User createUnverifiedUser() {
        User user = createVerifiedUser();
        user.setEmailVerified(false);
        return user;
    }

    @BeforeEach
    void setUp() {
        // Default: no session
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());
    }

    // =========================================================================
    // 1. SIGNUP FLOW
    // =========================================================================

    @Nested
    @DisplayName("Signup flow")
    class SignupFlow {

        @Test
        @DisplayName("Should register a new user and create verification token")
        void signup_fullSuccess() throws Exception {
            // Given: no existing user with this email or username
            given(userRepository.findByEmail(TEST_EMAIL)).willReturn(Optional.empty());
            given(userRepository.findByUsername(TEST_USERNAME)).willReturn(Optional.empty());
            given(passwordEncoder.encode(TEST_PASSWORD)).willReturn("$2a$12$encodedhash");
            given(userRepository.save(any())).willAnswer(invocation -> {
                User u = invocation.getArgument(0);
                u.setId(TEST_USER_ID);
                return u;
            });
            given(tokenService.generateToken()).willReturn("verify-token-raw");
            given(tokenService.hashToken("verify-token-raw")).willReturn("verify-token-hash");

            // When: signing up
            ResultActions result = mockMvc.perform(post("/api/auth/signup")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "%s", "username": "%s", "password": "%s"}
                                    """.formatted(TEST_EMAIL, TEST_USERNAME, TEST_PASSWORD)));

            // Then: 201 Created with user data
            result.andExpect(status().isCreated())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.username").value(TEST_USERNAME))
                    .andExpect(jsonPath("$.data.displayName").value(TEST_USERNAME))
                    .andExpect(jsonPath("$.data.id").isNotEmpty());

            // And: verification token was created
            verify(emailVerificationTokenRepository).save(any());
        }

        @Test
        @DisplayName("Should reject signup with duplicate email")
        void signup_duplicateEmail() throws Exception {
            given(userRepository.findByEmail(TEST_EMAIL)).willReturn(Optional.of(createVerifiedUser()));

            mockMvc.perform(post("/api/auth/signup")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "%s", "username": "other", "password": "%s"}
                                    """.formatted(TEST_EMAIL, TEST_PASSWORD)))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Email already in use."));
        }

        @Test
        @DisplayName("Should reject signup with duplicate username")
        void signup_duplicateUsername() throws Exception {
            given(userRepository.findByEmail("other@example.com")).willReturn(Optional.empty());
            given(userRepository.findByUsername(TEST_USERNAME)).willReturn(Optional.of(createVerifiedUser()));

            mockMvc.perform(post("/api/auth/signup")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "other@example.com", "username": "%s", "password": "%s"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Username already taken."));
        }

        @Test
        @DisplayName("Should reject signup with missing fields")
        void signup_missingFields() throws Exception {
            mockMvc.perform(post("/api/auth/signup")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false));
        }
    }

    // =========================================================================
    // 2. EMAIL VERIFICATION FLOW
    // =========================================================================

    @Nested
    @DisplayName("Email verification flow")
    class EmailVerificationFlow {

        @Test
        @DisplayName("Should verify email with valid token")
        void verifyEmail_success() throws Exception {
            User user = createUnverifiedUser();
            EmailVerificationToken token = new EmailVerificationToken();
            token.setUser(user);
            token.setToken("token-hash");
            token.setUsed(false);
            token.setExpiresAt(Instant.now().plusSeconds(3600));

            given(tokenService.hashToken("valid-token")).willReturn("token-hash");
            given(emailVerificationTokenRepository.findByToken("token-hash")).willReturn(Optional.of(token));
            given(userRepository.save(any())).willReturn(user);

            mockMvc.perform(post("/api/auth/verify-email")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"valid-token\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Email verified."));
        }

        @Test
        @DisplayName("Should reject verification with invalid token")
        void verifyEmail_invalidToken() throws Exception {
            given(tokenService.hashToken("invalid")).willReturn("bad-hash");
            given(emailVerificationTokenRepository.findByToken("bad-hash")).willReturn(Optional.empty());

            mockMvc.perform(post("/api/auth/verify-email")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"invalid\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid or expired token."));
        }

        @Test
        @DisplayName("Should reject verification with expired token")
        void verifyEmail_expiredToken() throws Exception {
            User user = createUnverifiedUser();
            EmailVerificationToken token = new EmailVerificationToken();
            token.setUser(user);
            token.setToken("expired-hash");
            token.setUsed(false);
            token.setExpiresAt(Instant.now().minusSeconds(3600)); // expired 1 hour ago

            given(tokenService.hashToken("expired-token")).willReturn("expired-hash");
            given(emailVerificationTokenRepository.findByToken("expired-hash")).willReturn(Optional.of(token));

            mockMvc.perform(post("/api/auth/verify-email")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"expired-token\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid or expired token."));
        }

        @Test
        @DisplayName("Should reject verification with already-used token")
        void verifyEmail_alreadyUsed() throws Exception {
            User user = createUnverifiedUser();
            EmailVerificationToken token = new EmailVerificationToken();
            token.setUser(user);
            token.setToken("used-hash");
            token.setUsed(true);
            token.setExpiresAt(Instant.now().plusSeconds(3600));

            given(tokenService.hashToken("used-token")).willReturn("used-hash");
            given(emailVerificationTokenRepository.findByToken("used-hash")).willReturn(Optional.of(token));

            mockMvc.perform(post("/api/auth/verify-email")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"used-token\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid or expired token."));
        }

        @Test
        @DisplayName("Should resend verification email")
        void resendVerification_success() throws Exception {
            given(userRepository.findByEmail(TEST_EMAIL)).willReturn(Optional.of(createUnverifiedUser()));
            given(tokenService.generateToken()).willReturn("new-verify-token");
            given(tokenService.hashToken("new-verify-token")).willReturn("new-verify-hash");

            mockMvc.perform(post("/api/auth/resend-verification")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\": \"%s\"}".formatted(TEST_EMAIL)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }
    }

    // =========================================================================
    // 3. LOGIN FLOW
    // =========================================================================

    @Nested
    @DisplayName("Login flow")
    class LoginFlow {

        @Test
        @DisplayName("Should authenticate with valid credentials and return session cookie")
        void login_success() throws Exception {
            User user = createVerifiedUser();
            Device device = new Device();
            device.setDeviceUuid("device-uuid");
            device.setUser(user);

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.save(any())).willReturn(device);
            given(sessionService.createSession(any(), any(), any(), any()))
                    .willReturn(TEST_SESSION_TOKEN);

            mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.user.username").value(TEST_USERNAME))
                    .andExpect(jsonPath("$.data.user.displayName").value(TEST_USERNAME));
        }

        @Test
        @DisplayName("Should authenticate with email instead of username")
        void login_withEmail() throws Exception {
            User user = createVerifiedUser();
            Device device = new Device();
            device.setDeviceUuid("device-uuid");
            device.setUser(user);

            given(loginService.authenticate(eq(TEST_EMAIL), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.save(any())).willReturn(device);
            given(sessionService.createSession(any(), any(), any(), any()))
                    .willReturn(TEST_SESSION_TOKEN);

            mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s"}
                                    """.formatted(TEST_EMAIL, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should reject login with invalid credentials")
        void login_invalidCredentials() throws Exception {
            given(loginService.authenticate(any(), eq("wrong"), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(false, null, "Invalid email or password."));

            mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "wrong"}
                                    """.formatted(TEST_USERNAME)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid email or password."));
        }

        @Test
        @DisplayName("Should reject login with missing fields")
        void login_missingFields() throws Exception {
            mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andExpect(status().isBadRequest());
        }

        @Test
        @DisplayName("Should reuse the existing device row when the same deviceUuid is sent")
        void login_reusesDeviceForSameDeviceUuid() throws Exception {
            User user = createVerifiedUser();
            Device existingDevice = new Device();
            existingDevice.setId(UUID.randomUUID());
            existingDevice.setUser(user);
            existingDevice.setDeviceUuid("stable-device-uuid");

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.findByDeviceUuid("stable-device-uuid")).willReturn(Optional.of(existingDevice));
            given(deviceRepository.save(any())).willAnswer(invocation -> invocation.getArgument(0));
            given(sessionService.createSession(any(), any(), any(), any()))
                    .willReturn(TEST_SESSION_TOKEN);

            mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s", "deviceUuid": "stable-device-uuid"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.deviceUuid").value("stable-device-uuid"));

            ArgumentCaptor<Device> deviceCaptor = ArgumentCaptor.forClass(Device.class);
            verify(deviceRepository).save(deviceCaptor.capture());
            assertSame(existingDevice, deviceCaptor.getValue(),
                    "Existing device should be reused, not recreated");
        }
    }

    // =========================================================================
    // 4. SESSION / ME FLOW
    // =========================================================================

    @Nested
    @DisplayName("Session and /me flow")
    class SessionFlow {

        @Test
        @DisplayName("Should return user data when authenticated")
        void me_authenticated() throws Exception {
            User user = createVerifiedUser();
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));

            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.username").value(TEST_USERNAME))
                    .andExpect(jsonPath("$.data.displayName").value(TEST_USERNAME));
        }

        @Test
        @DisplayName("Should return 401 when not authenticated")
        void me_unauthenticated() throws Exception {
            // sessionExtractor already returns empty from setUp
            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Not authenticated."));
        }

        @Test
        @DisplayName("Should revoke session on logout")
        void logout_success() throws Exception {
            mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Logged out."));

            // Verify session cookie is cleared
            MockHttpServletResponse response = mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andReturn()
                    .getResponse();

            String setCookie = response.getHeader("Set-Cookie");
            assert setCookie != null && setCookie.contains("Max-Age=0") :
                    "Logout should set cookie with Max-Age=0 to clear it";
        }
    }

    // =========================================================================
    // 5. PASSWORD RESET FLOW
    // =========================================================================

    @Nested
    @DisplayName("Password reset flow")
    class PasswordResetFlow {

        @Test
        @DisplayName("Should request password reset for existing email")
        void forgotPassword_success() throws Exception {
            given(userRepository.findByEmail(TEST_EMAIL)).willReturn(Optional.of(createVerifiedUser()));
            given(tokenService.generateToken()).willReturn("reset-token-raw");
            given(tokenService.hashToken("reset-token-raw")).willReturn("reset-token-hash");

            mockMvc.perform(post("/api/auth/forgot-password")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\": \"%s\"}".formatted(TEST_EMAIL)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should return success even for unknown email (no user enumeration)")
        void forgotPassword_unknownEmail() throws Exception {
            given(userRepository.findByEmail("unknown@example.com")).willReturn(Optional.empty());

            mockMvc.perform(post("/api/auth/forgot-password")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\": \"unknown@example.com\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should reset password with valid token")
        void resetPassword_success() throws Exception {
            User user = createVerifiedUser();
            PasswordResetToken token = new PasswordResetToken();
            token.setUser(user);
            token.setToken("reset-hash");
            token.setUsed(false);
            token.setExpiresAt(Instant.now().plusSeconds(3600));

            given(tokenService.hashToken("valid-reset-token")).willReturn("reset-hash");
            given(passwordResetTokenRepository.findByToken("reset-hash")).willReturn(Optional.of(token));
            given(passwordEncoder.encode("NewStr0ng!Pass")).willReturn("new-encoded-hash");

            mockMvc.perform(post("/api/auth/reset-password")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"valid-reset-token\", \"newPassword\": \"NewStr0ng!Pass\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Password reset successful."));
        }

        @Test
        @DisplayName("Should reject reset with invalid token")
        void resetPassword_invalidToken() throws Exception {
            given(tokenService.hashToken("invalid-token")).willReturn("bad-hash");
            given(passwordResetTokenRepository.findByToken("bad-hash")).willReturn(Optional.empty());

            mockMvc.perform(post("/api/auth/reset-password")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"invalid-token\", \"newPassword\": \"NewStr0ng!Pass\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid or expired token."));
        }

        @Test
        @DisplayName("Should reject reset with expired token")
        void resetPassword_expiredToken() throws Exception {
            User user = createVerifiedUser();
            PasswordResetToken token = new PasswordResetToken();
            token.setUser(user);
            token.setToken("expired-hash");
            token.setUsed(false);
            token.setExpiresAt(Instant.now().minusSeconds(3600));

            given(tokenService.hashToken("expired-session")).willReturn("expired-hash");
            given(passwordResetTokenRepository.findByToken("expired-hash")).willReturn(Optional.of(token));

            mockMvc.perform(post("/api/auth/reset-password")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"expired-session\", \"newPassword\": \"NewStr0ng!Pass\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Invalid or expired token."));
        }
    }

    // =========================================================================
    // 6. FULL AUTH LIFECYCLE (Multi-step scenario)
    // =========================================================================

    @Nested
    @DisplayName("Full auth lifecycle scenarios")
    class AuthLifecycle {

        @Test
        @DisplayName("Complete unauthenticated flow: me before login returns 401")
        void fullLifecycle_unauthenticated() throws Exception {
            // Given: no session
            // Then: /me returns 401
            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false));
        }

        @Test
        @DisplayName("Complete signup + verify + login + me + logout + me cycle")
        void fullLifecycle_signupVerifyLoginLogout() throws Exception {
            // Phase 1: Signup
            User user = createUnverifiedUser();
            given(userRepository.findByEmail(TEST_EMAIL)).willReturn(Optional.empty());
            given(userRepository.findByUsername(TEST_USERNAME)).willReturn(Optional.empty());
            given(passwordEncoder.encode(TEST_PASSWORD)).willReturn("encoded");
            given(userRepository.save(any())).willReturn(user);
            given(tokenService.generateToken()).willReturn("verify-token");
            given(tokenService.hashToken("verify-token")).willReturn("verify-hash");

            mockMvc.perform(post("/api/auth/signup")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "%s", "username": "%s", "password": "%s"}
                                    """.formatted(TEST_EMAIL, TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.success").value(true));

            // Phase 2: Verify email
            user.setEmailVerified(true);
            EmailVerificationToken evToken = new EmailVerificationToken();
            evToken.setUser(user);
            evToken.setToken("verify-hash");
            evToken.setUsed(false);
            evToken.setExpiresAt(Instant.now().plusSeconds(3600));

            given(emailVerificationTokenRepository.findByToken("verify-hash")).willReturn(Optional.of(evToken));

            mockMvc.perform(post("/api/auth/verify-email")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"token\": \"verify-token\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));

            // Phase 3: Login
            Device device = new Device();
            device.setDeviceUuid("device-1");
            device.setUser(user);

            given(loginService.authenticate(eq(TEST_USERNAME), eq(TEST_PASSWORD), any(), any(), any()))
                    .willReturn(new LoginService.LoginResult(true, user, null));
            given(deviceRepository.save(any())).willReturn(device);
            given(sessionService.createSession(any(), any(), any(), any()))
                    .willReturn(TEST_SESSION_TOKEN);

            MockHttpServletResponse loginResponse = mockMvc.perform(post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login": "%s", "password": "%s"}
                                    """.formatted(TEST_USERNAME, TEST_PASSWORD)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.user.username").value(TEST_USERNAME))
                    .andReturn()
                    .getResponse();

            // Verify Set-Cookie header exists with correct cookie name
            String setCookie = loginResponse.getHeader("Set-Cookie");
            assert setCookie != null : "Login response must include Set-Cookie header";
            assert setCookie.contains("__Host-user_session=") :
                    "Session cookie must use __Host- prefix. Got: " + setCookie;
            assert setCookie.contains("Max-Age=") : "Session cookie must have Max-Age";
            assert setCookie.contains("Secure") : "Session cookie must be Secure";
            assert setCookie.contains("Path=/") : "Session cookie must have Path=/";

            // Phase 4: Access /me with session
            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));

            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.username").value(TEST_USERNAME));

            // Phase 5: Logout
            mockMvc.perform(post("/api/auth/logout")
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));

            // Phase 6: /me after logout returns 401
            given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

            mockMvc.perform(get("/api/auth/me"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false));
        }
    }
}
