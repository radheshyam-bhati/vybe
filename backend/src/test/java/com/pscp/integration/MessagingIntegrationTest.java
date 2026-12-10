package com.pscp.integration;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.AdminSessionService;
import com.pscp.service.PermissionService;
import com.pscp.service.UserAuditService;
import com.pscp.service.UserSessionExtractor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Comprehensive integration tests for the messaging lifecycle:
 * conversation creation → message sending → message retrieval →
 * reactions → deletion → authorization checks.
 */
@WebMvcTest(controllers = {
        com.pscp.controller.ConversationController.class,
        com.pscp.controller.MessageController.class
})
@Import(SecurityConfig.class)
@ActiveProfiles("test")
@DisplayName("Messaging Integration")
class MessagingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ConversationRepository conversationRepository;
    @MockBean
    private ConversationMemberRepository memberRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private MessageRepository messageRepository;
    @MockBean
    private MessageReactionRepository reactionRepository;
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

    private static final UUID CURRENT_USER_ID = UUID.randomUUID();
    private static final UUID TARGET_USER_ID = UUID.randomUUID();
    private static final UUID DM_CONV_ID = UUID.randomUUID();
    private static final UUID GROUP_CONV_ID = UUID.randomUUID();
    private static final UUID MESSAGE_ID = UUID.randomUUID();
    private static final String ENCRYPTED_CONTENT = "base64encryptedpayload==";

    private User currentUser;
    private User targetUser;

    @BeforeEach
    void setUp() {
        currentUser = new User();
        currentUser.setId(CURRENT_USER_ID);
        currentUser.setUsername("alice");
        currentUser.setDisplayName("Alice");
        currentUser.setEmail("alice@example.com");

        targetUser = new User();
        targetUser.setId(TARGET_USER_ID);
        targetUser.setUsername("bob");
        targetUser.setDisplayName("Bob");
        targetUser.setEmail("bob@example.com");

        // Default: user is authenticated
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(currentUser));
    }

    // =========================================================================
    // 1. CONVERSATION CREATION
    // =========================================================================

    @Nested
    @DisplayName("Conversation creation")
    class ConversationCreation {

        @Test
        @DisplayName("Should create a new DM conversation between two users")
        void createDm_success() throws Exception {
            // Given: target user exists and no existing DM exists
            given(userRepository.findById(TARGET_USER_ID)).willReturn(Optional.of(targetUser));
            given(memberRepository.findByUserId(CURRENT_USER_ID)).willReturn(List.of());
            given(conversationRepository.save(any())).willAnswer(invocation -> {
                Conversation conv = invocation.getArgument(0);
                conv.setId(DM_CONV_ID);
                return conv;
            });

            // When: creating DM conversation
            mockMvc.perform(post("/api/conversations")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"userId\": \"%s\", \"isGroup\": false}".formatted(TARGET_USER_ID)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.isGroup").value(false));
        }

        @Test
        @DisplayName("Should return existing DM conversation instead of creating duplicate")
        void createDm_returnsExisting() throws Exception {
            // Given: existing DM between these users
            Conversation existingConv = new Conversation();
            existingConv.setId(DM_CONV_ID);
            existingConv.setDm(true);

            ConversationMember myMembership = mock(ConversationMember.class);
            given(myMembership.getConversation()).willReturn(existingConv);
            given(myMembership.getUser()).willReturn(currentUser);
            given(myMembership.getRole()).willReturn("MEMBER");
            given(myMembership.getJoinedAt()).willReturn(Instant.now());
            given(myMembership.isPinned()).willReturn(false);
            given(myMembership.isArchived()).willReturn(false);

            ConversationMember otherMembership = mock(ConversationMember.class);
            given(otherMembership.getUser()).willReturn(targetUser);
            given(otherMembership.getRole()).willReturn("MEMBER");
            given(otherMembership.getJoinedAt()).willReturn(Instant.now());

            given(memberRepository.findByUserId(CURRENT_USER_ID)).willReturn(List.of(myMembership));
            given(memberRepository.findByConversationId(DM_CONV_ID)).willReturn(List.of(myMembership, otherMembership));

            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(currentUser));
            given(userRepository.findById(TARGET_USER_ID)).willReturn(Optional.of(targetUser));

            // When: creating the same DM
            mockMvc.perform(post("/api/conversations")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"userId\": \"%s\", \"isGroup\": false}".formatted(TARGET_USER_ID)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.id").value(DM_CONV_ID.toString()));
        }

        @Test
        @DisplayName("Should create a group conversation with multiple members")
        void createGroup_success() throws Exception {
            UUID member1Id = UUID.randomUUID();
            User member1 = new User();
            member1.setId(member1Id);
            member1.setUsername("charlie");

            given(sessionExtractor.extractUser(any())).willReturn(Optional.of(currentUser));
            given(userRepository.findById(CURRENT_USER_ID)).willReturn(Optional.of(currentUser));
            given(userRepository.findById(TARGET_USER_ID)).willReturn(Optional.of(targetUser));
            given(userRepository.findById(member1Id)).willReturn(Optional.of(member1));
            given(conversationRepository.save(any())).willAnswer(invocation -> {
                Conversation conv = invocation.getArgument(0);
                conv.setId(GROUP_CONV_ID);
                return conv;
            });

            mockMvc.perform(post("/api/conversations")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"name": "The A-Team", "isGroup": true, "memberIds": ["%s", "%s"]}
                                    """.formatted(TARGET_USER_ID, member1Id)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.isGroup").value(true))
                    .andExpect(jsonPath("$.data.name").value("The A-Team"));
        }

        @Test
        @DisplayName("Should reject DM creation with missing userId")
        void createDm_missingUserId() throws Exception {
            mockMvc.perform(post("/api/conversations")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"isGroup\": false}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false));
        }

        @Test
        @DisplayName("Should reject conversation creation when unauthenticated")
        void createConversation_unauthorized() throws Exception {
            given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

            mockMvc.perform(post("/api/conversations")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"userId\": \"%s\"}".formatted(TARGET_USER_ID)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.success").value(false));
        }
    }

    // =========================================================================
    // 2. MESSAGE SENDING
    // =========================================================================

    @Nested
    @DisplayName("Message sending")
    class MessageSending {

        @Test
        @DisplayName("Should send an encrypted message in a conversation")
        void sendMessage_success() throws Exception {
            // Given: user is a member of the conversation
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));

            Message savedMessage = mock(Message.class);
            given(savedMessage.getId()).willReturn(MESSAGE_ID);
            Conversation conv = new Conversation();
            conv.setId(DM_CONV_ID);
            given(savedMessage.getConversation()).willReturn(conv);
            given(savedMessage.getSender()).willReturn(currentUser);
            given(savedMessage.getEncryptedPayload()).willReturn(ENCRYPTED_CONTENT.getBytes());
            given(savedMessage.getMessageType()).willReturn("text");
            given(savedMessage.getCreatedAt()).willReturn(Instant.now());
            given(messageRepository.save(any())).willReturn(savedMessage);

            // When: sending an encrypted message
            mockMvc.perform(post("/api/messages")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"conversationId": "%s", "ciphertext": "%s", "iv": "base64iv=="}
                                    """.formatted(DM_CONV_ID, ENCRYPTED_CONTENT)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should send a message with reply-to reference")
        void sendMessage_withReply() throws Exception {
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));

            Message parentMessage = new Message();
            parentMessage.setId(MESSAGE_ID);

            Message savedMessage = mock(Message.class);
            given(savedMessage.getId()).willReturn(UUID.randomUUID());
            given(savedMessage.getSender()).willReturn(currentUser);
            given(savedMessage.getEncryptedPayload()).willReturn(ENCRYPTED_CONTENT.getBytes());
            given(savedMessage.getMessageType()).willReturn("text");
            given(savedMessage.getReplyToMessage()).willReturn(parentMessage);
            given(savedMessage.getCreatedAt()).willReturn(Instant.now());
            Conversation conv = new Conversation();
            conv.setId(DM_CONV_ID);
            given(savedMessage.getConversation()).willReturn(conv);

            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(parentMessage));
            given(messageRepository.save(any())).willReturn(savedMessage);

            mockMvc.perform(post("/api/messages")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"conversationId": "%s", "ciphertext": "%s", "replyToMessageId": "%s"}
                                    """.formatted(DM_CONV_ID, ENCRYPTED_CONTENT, MESSAGE_ID)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should reject message when user is not a member")
        void sendMessage_notMember() throws Exception {
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.empty());

            mockMvc.perform(post("/api/messages")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"conversationId": "%s", "ciphertext": "%s"}
                                    """.formatted(DM_CONV_ID, ENCRYPTED_CONTENT)))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Not a member of this conversation."));
        }
    }

    // =========================================================================
    // 3. MESSAGE RETRIEVAL
    // =========================================================================

    @Nested
    @DisplayName("Message retrieval")
    class MessageRetrieval {

        @Test
        @DisplayName("Should retrieve messages from a conversation")
        void getMessages_success() throws Exception {
            // Create mocks FIRST to avoid UnfinishedStubbing (createMembership calls given() internally)
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            Message msg1 = createMockMessage(1);
            Message msg2 = createMockMessage(2);

            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));
            given(messageRepository.findByConversationIdOrderByCreatedAtAsc(DM_CONV_ID))
                    .willReturn(List.of(msg1, msg2));

            mockMvc.perform(get("/api/conversations/{convId}/messages", DM_CONV_ID))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data").isArray())
                    .andExpect(jsonPath("$.data.length()").value(2));
        }

        @Test
        @DisplayName("Should enforce pagination limit (max 100)")
        void getMessages_paginationLimit() throws Exception {
            // Create mocks FIRST to avoid UnfinishedStubbing
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            Message msg1 = createMockMessage(1);

            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));
            given(messageRepository.findByConversationIdOrderByCreatedAtAsc(DM_CONV_ID))
                    .willReturn(List.of(msg1));

            mockMvc.perform(get("/api/conversations/{convId}/messages?limit=200", DM_CONV_ID))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data").isArray());
        }

        @Test
        @DisplayName("Should reject message retrieval for non-members")
        void getMessages_notMember() throws Exception {
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.empty());

            mockMvc.perform(get("/api/conversations/{convId}/messages", DM_CONV_ID))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Not a member."));
        }
    }

    // =========================================================================
    // 4. MESSAGE REACTIONS
    // =========================================================================

    @Nested
    @DisplayName("Message reactions")
    class MessageReactions {

        @Test
        @DisplayName("Should add a reaction to a message")
        void addReaction_success() throws Exception {
            Message msg = createMockMessage(1);
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "member");
            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));
            given(reactionRepository.findByMessageIdAndUserId(MESSAGE_ID, CURRENT_USER_ID))
                    .willReturn(List.of());

            mockMvc.perform(post("/api/messages/{id}/reactions", MESSAGE_ID)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"reaction\": \"❤️\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Reaction added."));
        }

        @Test
        @DisplayName("Should update existing reaction instead of creating duplicate")
        void addReaction_updatesExisting() throws Exception {
            Message msg = createMockMessage(1);
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "member");
            MessageReaction existingReaction = new MessageReaction();
            existingReaction.setReaction("👍");

            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));
            given(reactionRepository.findByMessageIdAndUserId(MESSAGE_ID, CURRENT_USER_ID))
                    .willReturn(List.of(existingReaction));

            mockMvc.perform(post("/api/messages/{id}/reactions", MESSAGE_ID)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"reaction\": \"❤️\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));
        }

        @Test
        @DisplayName("Should remove a reaction from a message")
        void removeReaction_success() throws Exception {
            Message msg = createMockMessage(1);
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "member");
            MessageReaction mr = new MessageReaction();
            mr.setReaction("❤️");

            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));
            given(reactionRepository.findByMessageIdAndUserId(MESSAGE_ID, CURRENT_USER_ID))
                    .willReturn(List.of(mr));

            mockMvc.perform(delete("/api/messages/{id}/reactions", MESSAGE_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Reaction removed."));
        }

        @Test
        @DisplayName("Should reject reaction on non-existent message")
        void addReaction_messageNotFound() throws Exception {
            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.empty());

            mockMvc.perform(post("/api/messages/{id}/reactions", MESSAGE_ID)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"reaction\": \"❤️\"}"))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.success").value(false));
        }

        @Test
        @DisplayName("Should reject reaction with empty emoji")
        void addReaction_emptyEmoji() throws Exception {
            Message msg = createMockMessage(1);
            ConversationMember membership = createMembership(DM_CONV_ID, currentUser, "member");
            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(membership));

            mockMvc.perform(post("/api/messages/{id}/reactions", MESSAGE_ID)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"reaction\": \"\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false));
        }
    }

    // =========================================================================
    // 5. MESSAGE DELETION
    // =========================================================================

    @Nested
    @DisplayName("Message deletion")
    class MessageDeletion {

        @Test
        @DisplayName("Should soft-delete own message")
        void deleteMessage_ownMessage() throws Exception {
            Message msg = new Message();
            msg.setId(MESSAGE_ID);
            msg.setSender(currentUser);
            Conversation conv = new Conversation();
            conv.setId(DM_CONV_ID);
            msg.setConversation(conv);

            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));

            mockMvc.perform(delete("/api/messages/{id}", MESSAGE_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Message deleted."));
        }

        @Test
        @DisplayName("Should reject deletion of another user's message")
        void deleteMessage_otherUserMessage() throws Exception {
            User otherUser = new User();
            otherUser.setId(UUID.randomUUID());

            Message msg = new Message();
            msg.setId(MESSAGE_ID);
            msg.setSender(otherUser);
            Conversation conv = new Conversation();
            conv.setId(DM_CONV_ID);
            msg.setConversation(conv);

            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.of(msg));

            mockMvc.perform(delete("/api/messages/{id}", MESSAGE_ID)
                            .with(csrf()))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Forbidden."));
        }

        @Test
        @DisplayName("Should reject deletion of non-existent message")
        void deleteMessage_notFound() throws Exception {
            given(messageRepository.findById(MESSAGE_ID)).willReturn(Optional.empty());

            mockMvc.perform(delete("/api/messages/{id}", MESSAGE_ID)
                            .with(csrf()))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.message").value("Message not found."));
        }
    }

    // =========================================================================
    // 6. CONVERSATION MANAGEMENT
    // =========================================================================

    @Nested
    @DisplayName("Conversation management")
    class ConversationManagement {

        @Test
        @DisplayName("Should list user's conversations")
        void listConversations() throws Exception {
            given(memberRepository.findByUserId(CURRENT_USER_ID)).willReturn(List.of());

            mockMvc.perform(get("/api/conversations"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data").isArray());
        }

        @Test
        @DisplayName("Should toggle conversation pin")
        void togglePin() throws Exception {
            ConversationMember member = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            given(member.isPinned()).willReturn(false, true);
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(member));

            mockMvc.perform(put("/api/conversations/{id}/pin", DM_CONV_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.pinned").value(true));
        }

        @Test
        @DisplayName("Should toggle conversation archive")
        void toggleArchive() throws Exception {
            ConversationMember member = createMembership(DM_CONV_ID, currentUser, "MEMBER");
            given(member.isArchived()).willReturn(false, true);
            given(memberRepository.findByConversationIdAndUserId(DM_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(member));

            mockMvc.perform(put("/api/conversations/{id}/archive", DM_CONV_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.archived").value(true));
        }

        @Test
        @DisplayName("Should add a member to a group conversation")
        void addGroupMember() throws Exception {
            UUID newMemberId = UUID.randomUUID();
            User newMember = new User();
            newMember.setId(newMemberId);

            Conversation groupConv = new Conversation();
            groupConv.setId(GROUP_CONV_ID);
            groupConv.setGroup(true);

            ConversationMember adminMember = createMembership(GROUP_CONV_ID, currentUser, "ADMIN");

            given(conversationRepository.findById(GROUP_CONV_ID)).willReturn(Optional.of(groupConv));
            given(memberRepository.findByConversationIdAndUserId(GROUP_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(adminMember));
            given(memberRepository.findByConversationIdAndUserId(GROUP_CONV_ID, newMemberId))
                    .willReturn(Optional.empty());
            given(userRepository.findById(newMemberId)).willReturn(Optional.of(newMember));

            mockMvc.perform(post("/api/conversations/{id}/members", GROUP_CONV_ID)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"userId\": \"%s\"}".formatted(newMemberId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Member added."));
        }

        @Test
        @DisplayName("Should allow leaving a group conversation")
        void leaveGroup() throws Exception {
            Conversation groupConv = new Conversation();
            groupConv.setId(GROUP_CONV_ID);
            groupConv.setGroup(true);

            ConversationMember myMembership = createMembership(GROUP_CONV_ID, currentUser, "MEMBER");

            given(conversationRepository.findById(GROUP_CONV_ID)).willReturn(Optional.of(groupConv));
            given(memberRepository.findByConversationIdAndUserId(GROUP_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(myMembership));
            given(memberRepository.findByConversationIdAndUserId(GROUP_CONV_ID, CURRENT_USER_ID))
                    .willReturn(Optional.of(myMembership));

            mockMvc.perform(delete("/api/conversations/{id}/members/{userId}", GROUP_CONV_ID, CURRENT_USER_ID)
                            .with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.message").value("Left the group."));
        }
    }

    // =========================================================================
    // Helper methods
    // =========================================================================

    private ConversationMember createMembership(UUID convId, User user, String role) {
        Conversation conv = new Conversation();
        conv.setId(convId);

        ConversationMember member = mock(ConversationMember.class);
        given(member.getConversation()).willReturn(conv);
        given(member.getUser()).willReturn(user);
        given(member.getRole()).willReturn(role);
        given(member.getJoinedAt()).willReturn(Instant.now());
        given(member.isPinned()).willReturn(false);
        given(member.isArchived()).willReturn(false);
        return member;
    }

    private Message createMockMessage(int num) {
        Message msg = mock(Message.class);
        given(msg.getId()).willReturn(num == 1 ? MESSAGE_ID : UUID.randomUUID());
        given(msg.getSender()).willReturn(currentUser);
        given(msg.getEncryptedPayload()).willReturn(ENCRYPTED_CONTENT.getBytes());
        given(msg.getMessageType()).willReturn("text");
        given(msg.getCreatedAt()).willReturn(Instant.now().plusSeconds(num));

        Conversation conv = new Conversation();
        conv.setId(DM_CONV_ID);
        given(msg.getConversation()).willReturn(conv);
        return msg;
    }
}
