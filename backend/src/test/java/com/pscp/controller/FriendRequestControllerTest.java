package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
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

@WebMvcTest(controllers = FriendRequestController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class FriendRequestControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private FriendRequestRepository friendRequestRepository;
    @MockBean
    private FriendshipRepository friendshipRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID targetId = UUID.randomUUID();
    private final UUID requestId = UUID.randomUUID();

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

    private FriendRequest createMockFriendRequest() {
        FriendRequest fr = new FriendRequest();
        fr.setId(requestId);
        fr.setSender(createMockUser());
        fr.setReceiver(createTargetUser());
        fr.setStatus("PENDING");
        return fr;
    }

    @Test
    void sendRequest_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(userRepository.findById(any())).willReturn(Optional.of(createTargetUser()));
        given(friendRequestRepository.findBySenderIdAndReceiverId(any(), any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/friend-requests")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(targetId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Friend request sent."));
    }

    @Test
    void getIncoming_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(friendRequestRepository.findByReceiverId(any())).willReturn(List.of(createMockFriendRequest()));

        mockMvc.perform(get("/api/friend-requests/incoming"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void getOutgoing_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(friendRequestRepository.findBySenderId(any())).willReturn(List.of(createMockFriendRequest()));

        mockMvc.perform(get("/api/friend-requests/outgoing"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void acceptRequest_success_returns200() throws Exception {
        FriendRequest fr = createMockFriendRequest();
        fr.setReceiver(createTargetUser());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createTargetUser()));
        given(friendRequestRepository.findById(any())).willReturn(Optional.of(fr));

        mockMvc.perform(post("/api/friend-requests/{id}/accept", requestId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Friend request accepted."));
    }

    @Test
    void declineRequest_success_returns200() throws Exception {
        FriendRequest fr = createMockFriendRequest();
        fr.setReceiver(createTargetUser());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createTargetUser()));
        given(friendRequestRepository.findById(any())).willReturn(Optional.of(fr));

        mockMvc.perform(post("/api/friend-requests/{id}/decline", requestId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Friend request declined."));
    }

    @Test
    void cancelRequest_success_returns200() throws Exception {
        FriendRequest fr = createMockFriendRequest();
        fr.setSender(createMockUser());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(friendRequestRepository.findById(any())).willReturn(Optional.of(fr));

        mockMvc.perform(delete("/api/friend-requests/{id}", requestId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Request cancelled."));
    }
}
