package com.pscp.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.InvitationRepository;
import com.pscp.repository.UserRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class InvitationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private InvitationRepository invitationRepository;

    @Autowired
    private FriendshipRepository friendshipRepository;

    @Autowired
    private FriendRequestRepository friendRequestRepository;

    @Autowired
    private UserRepository userRepository;

    private Cookie signupAndCookie(String email, String username, String displayName, String inviteToken) throws Exception {
        String body = inviteToken == null
                ? String.format("{\"email\":\"%s\",\"username\":\"%s\",\"password\":\"StrongPass123!\",\"displayName\":\"%s\"}",
                        email, username, displayName)
                : String.format("{\"email\":\"%s\",\"username\":\"%s\",\"password\":\"StrongPass123!\",\"displayName\":\"%s\",\"inviteToken\":\"%s\"}",
                        email, username, displayName, inviteToken);

        MvcResult res = mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();

        Cookie c = res.getResponse().getCookie("__Host-user_session");
        assertThat(c).isNotNull();
        return c;
    }

    @Test
    void inviteUnregisteredEmailAndRedeemOnSignup() throws Exception {
        Cookie inviterCookie = signupAndCookie("inviter@vybe.test", "inviter1", "Inviter One", null);
        String targetEmail = "newfriend@vybe.test";

        // 1. Invite unregistered email
        MvcResult invRes = mockMvc.perform(post("/api/invitations")
                        .with(csrf())
                        .cookie(inviterCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + targetEmail + "\",\"message\":\"Join me on Vybe!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.exists").value(false))
                .andExpect(jsonPath("$.data.invitation.recipientEmail").value(targetEmail))
                .andExpect(jsonPath("$.data.invitation.status").value("PENDING"))
                .andReturn();

        JsonNode invJson = objectMapper.readTree(invRes.getResponse().getContentAsString());
        String invId = invJson.path("data").path("invitation").path("id").asText();
        var savedInv = invitationRepository.findById(java.util.UUID.fromString(invId)).orElseThrow();
        String token = savedInv.getToken();
        assertThat(token).hasSizeGreaterThanOrEqualTo(32);

        // 2. Public validate endpoint returns inviter info
        mockMvc.perform(get("/api/invitations/validate").param("token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.recipientEmail").value(targetEmail))
                .andExpect(jsonPath("$.data.inviterName").value("Inviter One"));

        // 3. Recipient signs up with inviteToken
        signupAndCookie(targetEmail, "newfriend1", "New Friend", token);

        // 4. Invitation is marked ACCEPTED and bidirectional friendship is created directly
        var redeemed = invitationRepository.findById(savedInv.getId()).orElseThrow();
        assertThat(redeemed.getStatus()).isEqualTo("ACCEPTED");
        assertThat(redeemed.getAcceptedUserId()).isNotNull();

        var inviter = userRepository.findByEmail("inviter@vybe.test").orElseThrow();
        var recipient = userRepository.findByEmail(targetEmail).orElseThrow();
        assertThat(friendshipRepository.existsByUserIdAndFriendId(inviter.getId(), recipient.getId())).isTrue();
        assertThat(friendshipRepository.existsByUserIdAndFriendId(recipient.getId(), inviter.getId())).isTrue();

        // 5. Token cannot be reused
        mockMvc.perform(get("/api/invitations/validate").param("token", token))
                .andExpect(status().isNotFound());
    }

    @Test
    void inviteExistingUserReturnsProfileWithoutCreatingInvitation() throws Exception {
        Cookie inviterCookie = signupAndCookie("alice_inv@vybe.test", "aliceinv", "Alice Inv", null);
        signupAndCookie("bob_inv@vybe.test", "bobinv", "Bob Inv", null);

        mockMvc.perform(post("/api/invitations")
                        .with(csrf())
                        .cookie(inviterCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"bob_inv@vybe.test\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.exists").value(true))
                .andExpect(jsonPath("$.data.user.username").value("bobinv"))
                .andExpect(jsonPath("$.data.user.connectionStatus").value("NONE"));
    }

    @Test
    void cancelAndResendEnforceOwnership() throws Exception {
        Cookie owner = signupAndCookie("owner_inv@vybe.test", "ownerinv", "Owner", null);
        Cookie other = signupAndCookie("other_inv@vybe.test", "otherinv", "Other", null);

        MvcResult invRes = mockMvc.perform(post("/api/invitations")
                        .with(csrf())
                        .cookie(owner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"someone@vybe.test\"}"))
                .andExpect(status().isOk())
                .andReturn();

        String invId = objectMapper.readTree(invRes.getResponse().getContentAsString())
                .path("data").path("invitation").path("id").asText();

        // Other user cannot cancel or resend
        mockMvc.perform(post("/api/invitations/" + invId + "/cancel").with(csrf()).cookie(other))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/invitations/" + invId + "/resend").with(csrf()).cookie(other))
                .andExpect(status().isForbidden());

        // Owner can resend then cancel
        mockMvc.perform(post("/api/invitations/" + invId + "/resend").with(csrf()).cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING"));
        mockMvc.perform(post("/api/invitations/" + invId + "/cancel").with(csrf()).cookie(owner))
                .andExpect(status().isOk());
    }

    @Test
    void directChatInviteLink_createValidateAndRedeem_connectsAndCreatesDm() throws Exception {
        Cookie inviterCookie = signupAndCookie("link_inv@vybe.test", "linkinv", "Link Inviter", null);
        Cookie joinerCookie = signupAndCookie("link_join@vybe.test", "linkjoin", "Link Joiner", null);

        MvcResult linkRes = mockMvc.perform(post("/api/invitations/link")
                        .with(csrf())
                        .cookie(inviterCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\": \"Chat with me!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.joinUrl").isNotEmpty())
                .andReturn();

        String token = objectMapper.readTree(linkRes.getResponse().getContentAsString())
                .path("data").path("token").asText();

        mockMvc.perform(get("/api/invitations/validate").param("token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.isDirectLink").value(true))
                .andExpect(jsonPath("$.data.inviterName").value("Link Inviter"));

        mockMvc.perform(post("/api/invitations/link/redeem")
                        .with(csrf())
                        .cookie(joinerCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"" + token + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.conversationId").isNotEmpty());

        var inviter = userRepository.findByEmail("link_inv@vybe.test").orElseThrow();
        var joiner = userRepository.findByEmail("link_join@vybe.test").orElseThrow();
        assertThat(friendshipRepository.existsByUserIdAndFriendId(inviter.getId(), joiner.getId())).isTrue();
    }
}
