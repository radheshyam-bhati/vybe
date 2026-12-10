package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.AdminSessionService;
import com.pscp.service.PermissionService;
import com.pscp.service.UserAuditService;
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

@WebMvcTest(controllers = MessageController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class MessageControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private MessageRepository messageRepository;
    @MockBean
    private MessageReactionRepository reactionRepository;
    @MockBean
    private ConversationRepository conversationRepository;
    @MockBean
    private ConversationMemberRepository memberRepository;
    @MockBean
    private PermissionService permissionService;
    @MockBean
    private UserAuditService auditService;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private com.pscp.websocket.ChatWebSocketHandler chatWebSocketHandler;

    private final UUID userId = UUID.randomUUID();
    private final UUID convId = UUID.randomUUID();
    private final UUID msgId = UUID.randomUUID();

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
        conv.setGroup(true);
        return conv;
    }

    private ConversationMember createMockMember() {
        ConversationMember member = new ConversationMember();
        member.setConversation(createMockConversation());
        member.setUser(createMockUser());
        member.setRole("MEMBER");
        return member;
    }

    @Test
    void sendMessage_success_returns200() throws Exception {
        User user = createMockUser();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(createMockMember()));
        Message msg = org.mockito.Mockito.mock(Message.class);
        given(msg.getId()).willReturn(msgId);
        given(msg.getConversation()).willReturn(createMockConversation());
        given(msg.getSender()).willReturn(user);
        given(msg.getEncryptedPayload()).willReturn(new byte[0]);
        given(msg.getMessageType()).willReturn("text");
        given(msg.getCreatedAt()).willReturn(java.time.Instant.now());
        given(messageRepository.save(any())).willReturn(msg);

        mockMvc.perform(post("/api/messages")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\": \"%s\", \"ciphertext\": \"encrypted\"}".formatted(convId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void sendMessage_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/messages")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\": \"%s\", \"ciphertext\": \"encrypted\"}".formatted(convId)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void sendMessage_notMember_returns403() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/messages")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\": \"%s\", \"ciphertext\": \"encrypted\"}".formatted(convId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Not a member of this conversation."));
    }

    @Test
    void getMessages_success_returns200() throws Exception {
        User user = createMockUser();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(createMockMember()));
        given(messageRepository.findByConversationIdOrderByCreatedAtAsc(any())).willReturn(List.of());

        mockMvc.perform(get("/api/conversations/{convId}/messages", convId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void getMessages_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/conversations/{convId}/messages", convId))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void deleteMessage_success_returns200() throws Exception {
        User user = createMockUser();
        Message msg = new Message();
        msg.setId(msgId);
        msg.setSender(user);
        msg.setConversation(createMockConversation());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(messageRepository.findById(any())).willReturn(Optional.of(msg));

        mockMvc.perform(delete("/api/messages/{id}", msgId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Message deleted."));
    }

    @Test
    void deleteMessage_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(delete("/api/messages/{id}", msgId)
                        .with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void deleteMessage_forbidden_returns403() throws Exception {
        User sender = createMockUser();
        User otherUser = new User();
        otherUser.setId(UUID.randomUUID());
        Message msg = new Message();
        msg.setId(msgId);
        msg.setSender(otherUser);
        msg.setConversation(createMockConversation());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(sender));
        given(messageRepository.findById(any())).willReturn(Optional.of(msg));

        mockMvc.perform(delete("/api/messages/{id}", msgId)
                        .with(csrf()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Forbidden."));
    }

    @Test
    void deleteMessage_notFound_returns404() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(messageRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(delete("/api/messages/{id}", msgId)
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Message not found."));
    }

    @Test
    void addReaction_success_returns200() throws Exception {
        User user = createMockUser();
        Message msg = new Message();
        msg.setId(msgId);
        msg.setConversation(createMockConversation());

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(messageRepository.findById(any())).willReturn(Optional.of(msg));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(createMockMember()));
        given(reactionRepository.findByMessageIdAndUserId(any(), any())).willReturn(List.of());

        mockMvc.perform(post("/api/messages/{id}/reactions", msgId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reaction\": \"like\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Reaction added."));
    }

    @Test
    void addReaction_notFound_returns404() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(messageRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/messages/{id}/reactions", msgId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reaction\": \"like\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Message not found."));
    }

    @Test
    void removeReaction_success_returns200() throws Exception {
        User user = createMockUser();
        Message msg = new Message();
        msg.setId(msgId);
        msg.setConversation(createMockConversation());
        MessageReaction mr = new MessageReaction();
        mr.setReaction("like");

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user));
        given(messageRepository.findById(any())).willReturn(Optional.of(msg));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(createMockMember()));
        given(reactionRepository.findByMessageIdAndUserId(any(), any())).willReturn(List.of(mr));

        mockMvc.perform(delete("/api/messages/{id}/reactions", msgId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Reaction removed."));
    }
}
