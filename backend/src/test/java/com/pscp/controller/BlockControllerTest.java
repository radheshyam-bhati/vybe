package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.BlockedUser;
import com.pscp.entity.User;
import com.pscp.repository.BlockedUserRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AdminSessionService;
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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = BlockController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class BlockControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private BlockedUserRepository blockedUserRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID targetId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        user.setDisplayName("Test User");
        return user;
    }

    private User createTargetUser() {
        User user = new User();
        user.setId(targetId);
        user.setUsername("target");
        user.setDisplayName("Target");
        return user;
    }

    @Test
    void blockUser_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(userRepository.findById(any())).willReturn(Optional.of(createTargetUser()));
        given(blockedUserRepository.existsByBlockerIdAndBlockedId(any(), any())).willReturn(false);

        mockMvc.perform(post("/api/blocks")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(targetId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("User blocked."));
    }

    @Test
    void blockUser_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/blocks")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(targetId)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void unblockUser_success_returns200() throws Exception {
        BlockedUser bu = new BlockedUser();
        bu.setBlocker(createMockUser());
        bu.setBlocked(createTargetUser());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(blockedUserRepository.findByBlockerId(any())).willReturn(List.of(bu));

        mockMvc.perform(delete("/api/blocks/{blockedUserId}", targetId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("User unblocked."));
    }

    @Test
    void listBlocked_success_returns200() throws Exception {
        BlockedUser bu = org.mockito.Mockito.mock(BlockedUser.class);
        given(bu.getBlocked()).willReturn(createTargetUser());
        given(bu.getCreatedAt()).willReturn(java.time.Instant.now());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(blockedUserRepository.findByBlockerId(any())).willReturn(List.of(bu));

        mockMvc.perform(get("/api/blocks"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }
}
