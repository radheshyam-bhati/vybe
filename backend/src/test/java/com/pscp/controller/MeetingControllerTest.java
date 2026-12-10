package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.entity.Meeting;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.MeetingRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.AuthEmailService;
import com.pscp.service.MediaTokenService;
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
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = MeetingController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class MeetingControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private MeetingRepository meetingRepository;
    @MockBean
    private ConversationMemberRepository memberRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private MediaTokenService mediaTokenService;
    @MockBean
    private AuthEmailService authEmailService;

    private final UUID creatorId = UUID.randomUUID();
    private final UUID intruderId = UUID.randomUUID();
    private final UUID meetingId = UUID.randomUUID();
    private final UUID convId = UUID.randomUUID();

    private User user(UUID id) {
        User u = new User();
        u.setId(id);
        u.setUsername("user" + id.toString().substring(0, 6));
        u.setDisplayName("User");
        return u;
    }

    private Meeting meeting() {
        Meeting m = new Meeting();
        m.setId(meetingId);
        m.setCreatorId(creatorId);
        m.setTitle("Test meeting");
        m.setConversationId(convId);
        m.setStatus("SCHEDULED");
        m.setStartTime(Instant.now());
        return m;
    }

    private String room() {
        return "meeting-" + meetingId;
    }

    @Test
    void roomToken_creatorAllowed_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(creatorId)));
        given(meetingRepository.findById(any())).willReturn(Optional.of(meeting()));
        given(mediaTokenService.isConfigured()).willReturn(true);
        given(mediaTokenService.getUrl()).willReturn("wss://media.example.com");
        given(mediaTokenService.mintToken(any(), any(), any(), anyLong(), anyBoolean(), anyBoolean(), anyBoolean()))
                .willReturn("jwt-token");

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"%s\"}".formatted(room())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.token").value("jwt-token"));
    }

    @Test
    void roomToken_conversationMemberAllowed_returns200() throws Exception {
        User memberUser = user(intruderId);
        Conversation conv = new Conversation();
        conv.setId(convId);
        ConversationMember member = new ConversationMember();
        member.setConversation(conv);
        member.setUser(memberUser);

        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(memberUser));
        given(meetingRepository.findById(any())).willReturn(Optional.of(meeting()));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.of(member));
        given(mediaTokenService.isConfigured()).willReturn(true);
        given(mediaTokenService.getUrl()).willReturn("wss://media.example.com");
        given(mediaTokenService.mintToken(any(), any(), any(), anyLong(), anyBoolean(), anyBoolean(), anyBoolean()))
                .willReturn("jwt-token");

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"%s\"}".formatted(room())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.token").value("jwt-token"));
    }

    @Test
    void roomToken_nonMemberForbidden_returns403() throws Exception {
        User intruder = user(intruderId);
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(intruder));
        given(meetingRepository.findById(any())).willReturn(Optional.of(meeting()));
        given(memberRepository.findByConversationIdAndUserId(any(), any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"%s\"}".formatted(room())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void roomToken_unknownMeetingForbidden_returns403() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(creatorId)));
        given(meetingRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"%s\"}".formatted(room())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void roomToken_invalidRoomBadRequest_returns400() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(creatorId)));

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"call-something\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void roomToken_unauthenticated_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/meetings/room-token")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"room\": \"%s\"}".formatted(room())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void resolveJoinLink_anonymous_returnsMeetingPreview() throws Exception {
        Meeting meeting = meeting();
        meeting.setJoinUrl("/meeting/public-token");
        given(meetingRepository.findByJoinUrl("/meeting/public-token")).willReturn(Optional.of(meeting));

        mockMvc.perform(get("/api/meetings/join/public-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.title").value("Test meeting"));
    }

    @Test
    void regenerateLink_creatorAllowed_updatesJoinUrl() throws Exception {
        Meeting m = meeting();
        m.setJoinUrl("/meeting/oldtoken");
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(creatorId)));
        given(meetingRepository.findById(meetingId)).willReturn(Optional.of(m));
        given(meetingRepository.save(any())).willAnswer(inv -> inv.getArgument(0));

        mockMvc.perform(post("/api/meetings/%s/regenerate-link".formatted(meetingId))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.joinUrl").isNotEmpty());
    }

    @Test
    void regenerateLink_nonCreatorForbidden_returns403() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(intruderId)));
        given(meetingRepository.findById(meetingId)).willReturn(Optional.of(meeting()));

        mockMvc.perform(post("/api/meetings/%s/regenerate-link".formatted(meetingId))
                        .with(csrf()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void inviteByEmail_batchEmails_returnsPerRecipientStatus() throws Exception {
        Meeting m = meeting();
        m.setJoinUrl("/meeting/abc123");
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(user(creatorId)));
        given(meetingRepository.findById(meetingId)).willReturn(Optional.of(m));
        given(authEmailService.sendMeetingInvite(any(), any(), any(), any(), any())).willReturn(true);

        mockMvc.perform(post("/api/meetings/%s/invite-email".formatted(meetingId))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emails\": [\"a@example.com\", \"b@example.com\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.sent").value(true))
                .andExpect(jsonPath("$.data.results.length()").value(2));
    }
}
