package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.AdminSessionService;
import com.pscp.service.UserProfileService;
import com.pscp.service.UserSessionExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = UserController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class UserControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private UserRepository userRepository;
    @MockBean
    private UserSettingRepository userSettingRepository;
    @MockBean
    private FriendshipRepository friendshipRepository;
    @MockBean
    private FriendRequestRepository friendRequestRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private PasswordEncoder passwordEncoder;
    @MockBean
    private UserProfileService userProfileService;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        user.setDisplayName("Test User");
        user.setEmail("test@example.com");
        return user;
    }

    @Test
    void getMe_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(get("/api/users/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.username").value("testuser"));
    }

    @Test
    void getMe_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/users/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Not authenticated."));
    }

    @Test
    void updateMe_success_returns200() throws Exception {
        User user = createMockUser();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userRepository.save(any())).willReturn(user);

        mockMvc.perform(put("/api/users/me")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\": \"New Name\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.displayName").value("New Name"));
    }

    @Test
    void updateMe_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(put("/api/users/me")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\": \"New Name\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void changePassword_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(put("/api/users/me/password")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\": \"OldP@ssword123\", \"newPassword\": \"NewP@ssword456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Password changed."));
    }

    @Test
    void changePassword_wrongPassword_returns400() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        org.mockito.BDDMockito.willThrow(new IllegalArgumentException("Current password is incorrect"))
                .given(userProfileService).changePassword(any(), any(), any(), any(), any());

        mockMvc.perform(put("/api/users/me/password")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\": \"OldP@ssword123\", \"newPassword\": \"NewP@ssword456\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Current password is incorrect"));
    }

    @Test
    void getSettings_success_returns200() throws Exception {
        User user = createMockUser();
        UserSetting settings = new UserSetting();
        settings.setUser(user);
        settings.setTheme("dark");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userSettingRepository.findByUserId(any())).willReturn(Optional.of(settings));

        mockMvc.perform(get("/api/users/me/settings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.theme").value("dark"));
    }

    @Test
    void updateSettings_success_returns200() throws Exception {
        User user = createMockUser();
        UserSetting settings = new UserSetting();
        settings.setUser(user);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userSettingRepository.findByUserId(any())).willReturn(Optional.of(settings));

        mockMvc.perform(put("/api/users/me/settings")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"theme\": \"light\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Settings updated."));
    }

    @Test
    void updateSettings_invalidTheme_returns400() throws Exception {
        User user = createMockUser();
        UserSetting settings = new UserSetting();
        settings.setUser(user);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userSettingRepository.findByUserId(any())).willReturn(Optional.of(settings));

        mockMvc.perform(put("/api/users/me/settings")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"theme\": \"neon\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void deleteAccount_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/users/me")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"confirmation\": \"Secret123!@#\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void searchUsers_success_returns200() throws Exception {
        User user = createMockUser();
        User other = new User();
        other.setId(UUID.randomUUID());
        other.setUsername("other");
        other.setDisplayName("Other");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userRepository.findByUsernameContainingIgnoreCase(any())).willReturn(List.of(other));

        mockMvc.perform(get("/api/users/search?q=ot"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void searchUsers_tooShortQuery_returns400() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));

        mockMvc.perform(get("/api/users/search?q=a"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Query must be at least 2 characters."));
    }

    @Test
    void searchUsers_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/users/search?q=test"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }
}
