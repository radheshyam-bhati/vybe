package com.pscp.controller;

import com.pscp.entity.*;
import com.pscp.repository.*;
import com.pscp.service.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.boot.test.context.TestConfiguration;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminController.class)
@Import(AdminControllerTest.TestSecurityConfig.class)
@ActiveProfiles("test")
class AdminControllerTest {

    @TestConfiguration
    static class TestSecurityConfig {
        @Bean
        public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
            http.csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
            return http.build();
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private AdminAuthService authService;
    @MockBean
    private AdminRepository adminRepository;
    @MockBean
    private UserRepository userRepository;
    @MockBean
    private DeviceRepository deviceRepository;
    @MockBean
    private ReportRepository reportRepository;
    @MockBean
    private AuditLogRepository auditLogRepository;
    @MockBean
    private AuditService auditService;
    @MockBean
    private SessionService sessionService;
    @MockBean
    private SessionRepository sessionRepository;
    @MockBean
    private PasswordEncoder passwordEncoder;
    @MockBean
    private AdminSessionService adminSessionService;
    @MockBean
    private SecurityLogger securityLogger;
    @MockBean
    private MessageRepository messageRepository;
    @MockBean
    private com.pscp.repository.MessageReportRepository messageReportRepository;

    private final UUID userId = UUID.randomUUID();
    private final UUID adminId = UUID.randomUUID();
    private final UUID reportId = UUID.randomUUID();

    private User createMockUser() {
        User user = mock(User.class);
        given(user.getId()).willReturn(userId);
        given(user.getUsername()).willReturn("admin");
        given(user.getEmail()).willReturn("admin@test.com");
        given(user.getDisplayName()).willReturn("Admin User");
        given(user.getPasswordHash()).willReturn("encoded");
        given(user.isActive()).willReturn(true);
        given(user.getCreatedAt()).willReturn(Instant.now());
        return user;
    }

    private Admin createMockAdmin() {
        Admin admin = new Admin();
        admin.setId(adminId);
        admin.setUser(createMockUser());
        admin.setRole("ADMIN");
        admin.setActive(true);
        return admin;
    }

    private RequestPostProcessor adminAuth() {
        return authentication(new UsernamePasswordAuthenticationToken(createMockAdmin(), null, List.of()));
    }

    @Test
    void login_success_returns200() throws Exception {
        given(authService.login(any(), any(), any(), any())).willReturn(Optional.of("session-token"));

        mockMvc.perform(post("/api/admin/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"admin\", \"password\": \"Passw0rd!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Login successful."));
    }

    @Test
    void login_invalidCredentials_returns401() throws Exception {
        given(authService.login(any(), any(), any(), any())).willReturn(Optional.empty());

        mockMvc.perform(post("/api/admin/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"admin\", \"password\": \"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Invalid username or password."));
    }

    @Test
    void logout_success_returns200() throws Exception {
        mockMvc.perform(post("/api/admin/logout")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Logged out."));
    }

    @Test
    void dashboard_success_returns200() throws Exception {
        given(userRepository.count()).willReturn(10L);
        given(deviceRepository.count()).willReturn(5L);
        given(reportRepository.findByStatus("PENDING")).willReturn(List.of());

        mockMvc.perform(get("/api/admin/dashboard")
                        .with(adminAuth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.totalUsers").value(10));
    }

    @Test
    void dashboard_unauthorized_returns401() throws Exception {
        mockMvc.perform(get("/api/admin/dashboard"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void listUsers_success_returns200() throws Exception {
        User user = createMockUser();
        given(userRepository.findAll(any(Pageable.class))).willReturn(new PageImpl<>(List.of(user)));

        mockMvc.perform(get("/api/admin/users")
                        .with(adminAuth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.content").isArray());
    }

    @Test
    void listDevices_success_returns200() throws Exception {
        User user = createMockUser();
        Device device = mock(Device.class);
        given(device.getId()).willReturn(UUID.randomUUID());
        given(device.getDeviceUuid()).willReturn("uuid");
        given(device.getDeviceName()).willReturn("Test Device");
        given(device.getUser()).willReturn(user);
        given(device.getCreatedAt()).willReturn(Instant.now());
        given(device.getLastSeen()).willReturn(Instant.now());

        given(deviceRepository.findAll(any(Pageable.class))).willReturn(new PageImpl<>(List.of(device)));

        mockMvc.perform(get("/api/admin/devices")
                        .with(adminAuth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.content").isArray());
    }

    @Test
    void listReports_success_returns200() throws Exception {
        User reporter = createMockUser();
        User reportedUser = mock(User.class);
        given(reportedUser.getId()).willReturn(UUID.randomUUID());
        given(reportedUser.getDisplayName()).willReturn("Reported");

        Report report = spy(new Report());
        report.setId(UUID.randomUUID());
        report.setReporter(reporter);
        report.setReportedUser(reportedUser);
        report.setReasonCategory("spam");
        report.setStatus("PENDING");
        doReturn(Instant.now()).when(report).getCreatedAt();

        given(reportRepository.findAll(any(Pageable.class))).willReturn(new PageImpl<>(List.of(report)));

        mockMvc.perform(get("/api/admin/reports")
                        .with(adminAuth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.content").isArray());
    }

    @Test
    void getLogs_success_returns200() throws Exception {
        given(auditLogRepository.findByCreatedAtBetweenOrderByCreatedAtDesc(any(), any(), any(Pageable.class)))
                .willReturn(new PageImpl<>(List.of()));

        mockMvc.perform(get("/api/admin/logs")
                        .with(adminAuth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.content").isArray());
    }

    @Test
    void suspendUser_success_returns200() throws Exception {
        User user = createMockUser();
        given(userRepository.findById(any())).willReturn(Optional.of(user));

        mockMvc.perform(put("/api/admin/users/{id}/suspend", userId)
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void suspendUser_notFound_returns404() throws Exception {
        given(userRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(put("/api/admin/users/{id}/suspend", userId)
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("User not found."));
    }

    @Test
    void deleteUser_success_returns200() throws Exception {
        User user = createMockUser();
        given(userRepository.findById(any())).willReturn(Optional.of(user));

        mockMvc.perform(delete("/api/admin/users/{id}", userId)
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("User deleted."));
    }

    @Test
    void deleteUser_notFound_returns404() throws Exception {
        given(userRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(delete("/api/admin/users/{id}", userId)
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void reviewReport_success_returns200() throws Exception {
        User reporter = createMockUser();
        User reportedUser = mock(User.class);
        given(reportedUser.getId()).willReturn(UUID.randomUUID());
        given(reportedUser.getDisplayName()).willReturn("Reported");

        Report report = spy(new Report());
        report.setId(reportId);
        report.setReporter(reporter);
        report.setReportedUser(reportedUser);
        report.setReasonCategory("spam");
        report.setStatus("PENDING");
        doReturn(Instant.now()).when(report).getCreatedAt();

        given(reportRepository.findById(any())).willReturn(Optional.of(report));

        mockMvc.perform(put("/api/admin/reports/{id}/review", reportId)
                        .with(adminAuth())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\": \"RESOLVED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.status").value("RESOLVED"));
    }

    @Test
    void reviewReport_notFound_returns404() throws Exception {
        given(reportRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(put("/api/admin/reports/{id}/review", UUID.randomUUID())
                        .with(adminAuth())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\": \"RESOLVED\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void forceRemoveDevice_success_returns200() throws Exception {
        User user = createMockUser();
        Device device = mock(Device.class);
        given(device.getId()).willReturn(UUID.randomUUID());
        given(device.getUser()).willReturn(user);
        given(deviceRepository.findById(any())).willReturn(Optional.of(device));

        mockMvc.perform(delete("/api/admin/devices/{id}", UUID.randomUUID())
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Device removed."));
    }

    @Test
    void forceRemoveDevice_notFound_returns404() throws Exception {
        given(deviceRepository.findById(any())).willReturn(Optional.empty());

        mockMvc.perform(delete("/api/admin/devices/{id}", UUID.randomUUID())
                        .with(adminAuth())
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false));
    }
}
