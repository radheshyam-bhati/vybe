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

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ConversationController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class ConversationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ConversationRepository conversationRepository;
    @MockBean
    private ConversationMemberRepository memberRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID convId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        user.setDisplayName("Test User");
        return user;
    }

    private Conversation createMockConversation() {
        Conversation conv = mock(Conversation.class);
        given(conv.getId()).willReturn(convId);
        given(conv.isGroup()).willReturn(false);
        given(conv.isDm()).willReturn(true);
        given(conv.getName()).willReturn(null);
        given(conv.getCreatedAt()).willReturn(Instant.now());
        given(conv.getUpdatedAt()).willReturn(Instant.now());
        return conv;
    }

    private ConversationMember createMockMember(String role) {
        Conversation conv = createMockConversation();
        User user = createMockUser();
        ConversationMember member = mock(ConversationMember.class);
        given(member.getConversation()).willReturn(conv);
        given(member.getUser()).willReturn(user);
        given(member.getRole()).willReturn(role);
        given(member.getJoinedAt()).willReturn(Instant.now());
        given(member.isPinned()).willReturn(false);
        given(member.isArchived()).willReturn(false);
        return member;
    }

    @Test
    void createDmConversation_success_returns201() throws Exception {
        User user = createMockUser();
        User target = new User();
        target.setId(UUID.randomUUID());
        target.setUsername("target");
        target.setDisplayName("Target");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(userRepository.findById(any())).willReturn(Optional.of(target));
        given(memberRepository.findByUserId(any())).willReturn(List.of());
        Conversation conv = createMockConversation();
        given(conversationRepository.save(any())).willReturn(conv);
        ConversationMember member = createMockMember("ADMIN");
        given(memberRepository.findByConversationId(any())).willReturn(List.of(member));

        mockMvc.perform(post("/api/conversations")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\", \"isGroup\": false}".formatted(target.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void createConversation_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/conversations")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(UUID.randomUUID())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void listConversations_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(memberRepository.findByUserId(any())).willReturn(List.of());

        mockMvc.perform(get("/api/conversations"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void listConversations_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/conversations"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void getConversation_success_returns200() throws Exception {
        User user = createMockUser();
        Conversation conv = createMockConversation();
        ConversationMember member = createMockMember("ADMIN");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(conversationRepository.findById(any())).willReturn(Optional.of(conv));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));
        given(memberRepository.findByConversationId(any())).willReturn(List.of(member));

        mockMvc.perform(get("/api/conversations/{id}", convId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void getConversation_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/conversations/{id}", convId))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @SuppressWarnings("unchecked")
    @Test
    void addMember_success_returns200() throws Exception {
        User user = createMockUser();
        User target = new User();
        target.setId(UUID.randomUUID());
        target.setUsername("target");

        Conversation conv = createMockConversation();
        given(conv.isGroup()).willReturn(true);

        ConversationMember adminMember = createMockMember("ADMIN");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(conversationRepository.findById(any())).willReturn(Optional.of(conv));
        given(memberRepository.findByConversationIdAndUserId(any(), any()))
                .willReturn(Optional.of(adminMember), Optional.<ConversationMember>empty());
        given(userRepository.findById(any())).willReturn(Optional.of(target));

        mockMvc.perform(post("/api/conversations/{id}/members", convId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(target.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Member added."));
    }

    @Test
    void addMember_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/conversations/{id}/members", convId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\": \"%s\"}".formatted(UUID.randomUUID())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @SuppressWarnings("unchecked")
    @Test
    void removeMember_success_returns200() throws Exception {
        User user = createMockUser();
        UUID targetId = UUID.randomUUID();
        Conversation conv = createMockConversation();
        given(conv.isGroup()).willReturn(true);

        ConversationMember adminMember = createMockMember("ADMIN");

        ConversationMember targetMember = mock(ConversationMember.class);
        given(targetMember.getConversation()).willReturn(conv);
        User targetUser = new User();
        targetUser.setId(targetId);
        given(targetMember.getUser()).willReturn(targetUser);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(conversationRepository.findById(any())).willReturn(Optional.of(conv));
        given(memberRepository.findByConversationIdAndUserId(any(), any()))
                .willReturn(Optional.of(adminMember), Optional.<ConversationMember>of(targetMember));

        mockMvc.perform(delete("/api/conversations/{id}/members/{userId}", convId, targetId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Member removed."));
    }

    @Test
    void togglePin_success_returns200() throws Exception {
        User user = createMockUser();
        ConversationMember member = createMockMember("ADMIN");
        given(member.isPinned()).willReturn(false, true);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));

        mockMvc.perform(put("/api/conversations/{id}/pin", convId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.pinned").value(true));
    }

    @Test
    void toggleArchive_success_returns200() throws Exception {
        User user = createMockUser();
        ConversationMember member = createMockMember("ADMIN");
        given(member.isArchived()).willReturn(false, true);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));

        mockMvc.perform(put("/api/conversations/{id}/archive", convId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.archived").value(true));
    }
}
