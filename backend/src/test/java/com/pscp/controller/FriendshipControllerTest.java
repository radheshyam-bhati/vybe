package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.Friendship;
import com.pscp.entity.User;
import com.pscp.repository.FriendshipRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.FriendshipService;
import com.pscp.service.UserSessionExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = FriendshipController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class FriendshipControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private FriendshipRepository friendshipRepository;
    @MockBean
    private FriendshipService friendshipService;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID friendId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        user.setDisplayName("Test User");
        return user;
    }

    private User createFriendUser() {
        User user = new User();
        user.setId(friendId);
        user.setUsername("friend");
        user.setDisplayName("Friend");
        return user;
    }

    @Test
    void listFriends_success_returns200() throws Exception {
        Friendship f = org.mockito.Mockito.mock(Friendship.class);
        given(f.getFriend()).willReturn(createFriendUser());
        given(f.getCreatedAt()).willReturn(java.time.Instant.now());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(friendshipRepository.findByUserId(any())).willReturn(List.of(f));

        mockMvc.perform(get("/api/friends"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void removeFriend_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(friendshipRepository.findByUserIdAndFriendId(any(), any())).willReturn(Optional.of(new Friendship()));

        mockMvc.perform(delete("/api/friends/{id}", friendId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Friend removed."));
    }
}
