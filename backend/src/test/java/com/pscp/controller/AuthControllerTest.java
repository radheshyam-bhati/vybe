package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.EmailVerificationToken;
import com.pscp.entity.PasswordResetToken;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.repository.*;
import com.pscp.service.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AuthController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class AuthControllerTest {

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

    private final UUID userId = UUID.randomUUID();
    private final String email = "test@example.com";
    private final String username = "testuser";
    private final String password = "StrongP@ss1234";

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setEmail(email);
        user.setUsername(username);
        user.setDisplayName(username);
        user.setPasswordHash("encoded-hash");
        return user;
    }

    @Test
    void signup_success_returns201() throws Exception {
        given(userRepository.findByEmail(any())).willReturn(Optional.empty());
        given(userRepository.findByUsername(any())).willReturn(Optional.empty());
        given(passwordEncoder.encode(any())).willReturn("encoded-hash");
        given(userRepository.save(any())).willReturn(createMockUser());
        given(tokenService.generateToken()).willReturn("raw-token");
        given(tokenService.hashToken(any())).willReturn("token-hash");

        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "%s", "username": "%s", "password": "%s"}
                                """.formatted(email, username, password)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.username").value(username));
    }

    @Test
    void signup_duplicateEmail_returns409() throws Exception {
        given(userRepository.findByEmail(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "%s", "username": "other", "password": "%s"}
                                """.formatted(email, password)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Email already in use."));
    }

    @Test
    void signup_duplicateUsername_returns409() throws Exception {
        given(userRepository.findByEmail(any())).willReturn(Optional.empty());
        given(userRepository.findByUsername(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "other@test.com", "username": "%s", "password": "%s"}
                                """.formatted(username, password)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Username already taken."));
    }

    @Test
    void signup_validationError_returns400() throws Exception {
        mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void login_success_returns200() throws Exception {
        User user = createMockUser();
        Device device = new Device();
        device.setDeviceUuid("device-uuid");
        device.setUser(user);

        given(loginService.authenticate(any(), any(), any(), any(), any()))
                .willReturn(new LoginService.LoginResult(true, user, null));
        given(deviceRepository.save(any())).willReturn(device);
        given(sessionService.createSession(any(), any(), any(), any())).willReturn("session-token");

        mockMvc.perform(post("/api/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"login": "%s", "password": "%s"}
                                """.formatted(username, password)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.user.username").value(username));
    }

    @Test
    void login_invalidCredentials_returns401() throws Exception {
        given(loginService.authenticate(any(), any(), any(), any(), any()))
                .willReturn(new LoginService.LoginResult(false, null, "Invalid email or password."));

        mockMvc.perform(post("/api/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"login": "wrong", "password": "wrong"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Invalid email or password."));
    }

    @Test
    void login_missingFields_returns400() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void logout_success_returns200() throws Exception {
        mockMvc.perform(post("/api/auth/logout")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Logged out."));
    }

    @Test
    void me_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Not authenticated."));
    }

    @Test
    void verifyEmail_invalidToken_returns400() throws Exception {
        given(tokenService.hashToken(any())).willReturn("hash");
        given(emailVerificationTokenRepository.findByToken(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/auth/verify-email")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"invalid\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Invalid or expired token."));
    }

    @Test
    void verifyEmail_success_returns200() throws Exception {
        User user = createMockUser();
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setUsed(false);
        token.setExpiresAt(Instant.now().plusSeconds(3600));

        given(tokenService.hashToken(any())).willReturn("hash");
        given(emailVerificationTokenRepository.findByToken(any())).willReturn(Optional.of(token));

        mockMvc.perform(post("/api/auth/verify-email")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"valid-token\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Email verified."));
    }

    @Test
    void forgotPassword_success_returns200() throws Exception {
        given(userRepository.findByEmail(any())).willReturn(Optional.of(createMockUser()));
        given(tokenService.generateToken()).willReturn("raw-token");
        given(tokenService.hashToken(any())).willReturn("hash");

        mockMvc.perform(post("/api/auth/forgot-password")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"%s\"}".formatted(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void resetPassword_success_returns200() throws Exception {
        User user = createMockUser();
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setUsed(false);
        token.setExpiresAt(Instant.now().plusSeconds(3600));

        given(tokenService.hashToken(any())).willReturn("hash");
        given(passwordResetTokenRepository.findByToken(any())).willReturn(Optional.of(token));
        given(passwordEncoder.encode(any())).willReturn("new-hash");

        mockMvc.perform(post("/api/auth/reset-password")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"valid\", \"newPassword\": \"NewP@ss1word!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Password reset successful."));
    }

    @Test
    void resetPassword_invalidToken_returns400() throws Exception {
        given(tokenService.hashToken(any())).willReturn("hash");
        given(passwordResetTokenRepository.findByToken(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/auth/reset-password")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"invalid\", \"newPassword\": \"NewP@ss1word!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Invalid or expired token."));
    }
}
