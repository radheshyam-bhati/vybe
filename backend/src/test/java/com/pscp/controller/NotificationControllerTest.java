package com.pscp.controller;

import com.pscp.config.SecurityConfig;
import com.pscp.entity.Notification;
import com.pscp.entity.User;
import com.pscp.repository.NotificationRepository;
import com.pscp.service.AdminSessionService;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = NotificationController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class NotificationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private NotificationRepository notificationRepository;
    @MockBean
    private UserSessionExtractor sessionExtractor;
    @MockBean
    private AdminSessionService adminSessionService;

    private final UUID userId = UUID.randomUUID();
    private final UUID notifId = UUID.randomUUID();

    private User createMockUser() {
        User user = new User();
        user.setId(userId);
        user.setUsername("testuser");
        return user;
    }

    private Notification createMockNotification() {
        Notification n = org.mockito.Mockito.mock(Notification.class);
        org.mockito.BDDMockito.given(n.getId()).willReturn(notifId);
        org.mockito.BDDMockito.given(n.getUser()).willReturn(createMockUser());
        org.mockito.BDDMockito.given(n.getType()).willReturn("info");
        org.mockito.BDDMockito.given(n.getTitle()).willReturn("Test");
        org.mockito.BDDMockito.given(n.getBody()).willReturn("Body");
        org.mockito.BDDMockito.given(n.isRead()).willReturn(false);
        org.mockito.BDDMockito.given(n.getCreatedAt()).willReturn(java.time.Instant.now());
        return n;
    }

    @Test
    void listNotifications_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        Notification n = createMockNotification();
        given(notificationRepository.findByUserIdOrderByCreatedAtDesc(any())).willReturn(List.of(n));

        mockMvc.perform(get("/api/notifications"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    void listNotifications_unauthorized_returns401() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.empty());

        mockMvc.perform(get("/api/notifications"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void markAsRead_success_returns200() throws Exception {
        Notification n = createMockNotification();
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(notificationRepository.findById(any())).willReturn(Optional.of(n));

        mockMvc.perform(post("/api/notifications/{id}/read", notifId)
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Notification marked as read."));
    }

    @Test
    void markAllAsRead_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        Notification n = createMockNotification();
        given(notificationRepository.findByUserIdAndReadFalse(any())).willReturn(List.of(n));

        mockMvc.perform(post("/api/notifications/read-all")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("All notifications marked as read."));
    }

    @Test
    void getUnreadCount_success_returns200() throws Exception {
        given(sessionExtractor.extractUser(any())).willReturn(Optional.of(createMockUser()));
        given(notificationRepository.countByUserIdAndReadFalse(any())).willReturn(3);

        mockMvc.perform(get("/api/notifications/unread-count"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.count").value(3));
    }
}
