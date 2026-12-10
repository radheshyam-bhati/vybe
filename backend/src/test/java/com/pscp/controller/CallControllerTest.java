package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.AdminSessionService;
import com.pscp.service.GeoRoutingService;
import com.pscp.service.MediaTokenService;
import com.pscp.service.UserSessionExtractor;
import com.pscp.websocket.ChatWebSocketHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = CallController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class CallControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private CallSessionRepository callSessionRepository;
    @MockBean
    private ConversationRepository conversationRepository;
    @MockBean
    private ConversationMemberRepository memberRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private MediaTokenService mediaTokenService;
    @MockBean
    private GeoRoutingService geoRoutingService;
    @MockBean
    private ChatWebSocketHandler chatWebSocketHandler;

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
        Conversation conv = new Conversation();
        conv.setId(convId);
        return conv;
    }

    @Test
    void inviteCall_success_returns200() throws Exception {
        User user = createMockUser();
        Conversation conv = createMockConversation();
        ConversationMember member = new ConversationMember();
        member.setConversation(conv);
        member.setUser(user);

        CallSession session = org.mockito.Mockito.mock(CallSession.class);
        given(session.getId()).willReturn(UUID.randomUUID());
        given(session.getConversation()).willReturn(conv);
        given(session.getCaller()).willReturn(user);
        given(session.getCallType()).willReturn("audio");
        given(session.getStartedAt()).willReturn(Instant.now());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(conversationRepository.findById(any())).willReturn(Optional.of(conv));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));
        given(callSessionRepository.save(any())).willReturn(session);

        mockMvc.perform(post("/api/calls/invite")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\": \"%s\", \"callType\": \"audio\"}".formatted(convId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callType").value("audio"));
    }

    @Test
    void inviteCall_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/calls/invite")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\": \"%s\"}".formatted(convId)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void getCallToken_returnsToken_whenConfigured() throws Exception {
        User user = createMockUser();
        Conversation conv = createMockConversation();
        ConversationMember member = new ConversationMember();
        member.setConversation(conv);
        member.setUser(user);

        CallSession session = org.mockito.Mockito.mock(CallSession.class);
        given(session.getId()).willReturn(UUID.randomUUID());
        given(session.getConversation()).willReturn(conv);
        given(session.getCaller()).willReturn(user);
        given(session.getCallType()).willReturn("video");
        given(session.getStartedAt()).willReturn(Instant.now());
        given(session.getEndedAt()).willReturn(null);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(callSessionRepository.findById(any())).willReturn(Optional.of(session));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));
        given(mediaTokenService.isConfigured()).willReturn(true);
        given(mediaTokenService.getUrl()).willReturn("wss://media.example.com");
        given(mediaTokenService.mintToken(any(), any(), any(), anyLong(), anyBoolean(), anyBoolean(), anyBoolean()))
                .willReturn("jwt-token");

        mockMvc.perform(post("/api/calls/{id}/token", session.getId())
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.url").value("wss://media.example.com"))
                .andExpect(jsonPath("$.data.token").value("jwt-token"))
                .andExpect(jsonPath("$.data.room").value("call-" + session.getId()));
    }

    @Test
    void getCallToken_returns503_whenMediaUnconfigured() throws Exception {
        User user = createMockUser();
        Conversation conv = createMockConversation();
        ConversationMember member = new ConversationMember();
        member.setConversation(conv);
        member.setUser(user);

        CallSession session = org.mockito.Mockito.mock(CallSession.class);
        given(session.getId()).willReturn(UUID.randomUUID());
        given(session.getConversation()).willReturn(conv);
        given(session.getCaller()).willReturn(user);
        given(session.getCallType()).willReturn("audio");
        given(session.getStartedAt()).willReturn(Instant.now());
        given(session.getEndedAt()).willReturn(null);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(callSessionRepository.findById(any())).willReturn(Optional.of(session));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));
        given(mediaTokenService.isConfigured()).willReturn(false);

        mockMvc.perform(post("/api/calls/{id}/token", session.getId())
                        .with(csrf()))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void getCallHistory_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(callSessionRepository.findByCallerId(any())).willReturn(new ArrayList<>());

        mockMvc.perform(get("/api/calls/history"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }
}
