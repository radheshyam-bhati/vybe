package com.pscp.controller;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.pscp.dto.AdminDto;
import com.pscp.dto.AdminLoginRequest;
import com.pscp.dto.PageDto;
import com.pscp.dto.PasswordChangeRequest;
import com.pscp.dto.UpdateAdminRequest;
import com.pscp.dto.UserDto;
import com.pscp.entity.Admin;
import com.pscp.entity.MessageReport;
import com.pscp.entity.Report;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.AuditLogRepository;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.MessageReportRepository;
import com.pscp.repository.MessageRepository;
import com.pscp.repository.ReportRepository;
import com.pscp.repository.SessionRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AdminAuthService;
import com.pscp.service.AdminSessionService;
import com.pscp.service.AuditService;
import com.pscp.service.SecurityLogger;
import com.pscp.service.SessionService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;

@Tag(name = "Admin Management", description = "Admin dashboard, user and device management, reports, audit logs")
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private static final String SESSION_COOKIE = "admin_session";

    private final AdminAuthService authService;
    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final ReportRepository reportRepository;
    private final AuditLogRepository auditLogRepository;
    private final AuditService auditService;
    private final SessionService sessionService;
    private final SessionRepository sessionRepository;
    private final PasswordEncoder passwordEncoder;
    private final AdminSessionService adminSessionService;
    private final SecurityLogger securityLogger;
    private final MessageRepository messageRepository;
    private final MessageReportRepository messageReportRepository;

    public AdminController(AdminAuthService authService,
            AdminRepository adminRepository,
            UserRepository userRepository,
            DeviceRepository deviceRepository,
            ReportRepository reportRepository,
            AuditLogRepository auditLogRepository,
            AuditService auditService,
            SessionService sessionService,
            SessionRepository sessionRepository,
            PasswordEncoder passwordEncoder,
            AdminSessionService adminSessionService,
            SecurityLogger securityLogger,
            MessageRepository messageRepository,
            MessageReportRepository messageReportRepository) {
        this.authService = authService;
        this.adminRepository = adminRepository;
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.reportRepository = reportRepository;
        this.auditLogRepository = auditLogRepository;
        this.auditService = auditService;
        this.sessionService = sessionService;
        this.sessionRepository = sessionRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminSessionService = adminSessionService;
        this.securityLogger = securityLogger;
        this.messageRepository = messageRepository;
        this.messageReportRepository = messageReportRepository;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody AdminLoginRequest request,
            HttpServletRequest httpRequest) {
        String ipAddress = httpRequest.getRemoteAddr();
        String userAgent = httpRequest.getHeader("User-Agent");

        var opt = authService.login(request.getUsername(), request.getPassword(), ipAddress, userAgent);
        if (opt.isEmpty()) {
            return ResponseEntity.status(401)
                    .body(Map.of("success", false, "message", "Invalid username or password."));
        }

        String token = opt.get();
        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, token)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofHours(12))
                .sameSite("Strict")
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "message", "Login successful."));
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest httpRequest) {
        var cookies = httpRequest.getCookies();
        if (cookies != null) {
            for (var cookie : cookies) {
                if (SESSION_COOKIE.equals(cookie.getName())) {
                    authService.logout(cookie.getValue());
                    break;
                }
            }
        }

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, "")
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(0)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "message", "Logged out."));
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(@AuthenticationPrincipal Admin admin) {
        if (admin == null) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        return ResponseEntity.ok(Map.of("success", true, "data", AdminDto.fromEntity(admin)));
    }

    @PutMapping("/me")
    public ResponseEntity<?> updateMe(@Valid @RequestBody UpdateAdminRequest request,
            @AuthenticationPrincipal Admin admin) {
        if (admin == null) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        if (request.getEmail() != null) {
            admin.getUser().setEmail(request.getEmail());
        }
        adminRepository.save(admin);

        return ResponseEntity.ok(Map.of("success", true, "data", AdminDto.fromEntity(admin)));
    }

    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(@Valid @RequestBody PasswordChangeRequest request,
            @AuthenticationPrincipal Admin admin,
            HttpServletRequest httpRequest) {
        if (admin == null) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User adminUser = admin.getUser();
        if (!passwordEncoder.matches(request.getCurrentPassword(), adminUser.getPasswordHash())) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Current password is incorrect."));
        }
        adminUser.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(adminUser);

        adminSessionService.revokeAllSessions(admin.getId());
        securityLogger.log("PASSWORD_CHANGED", adminUser.getEmail(), adminUser.getId(),
                httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/admin/change-password");

        return ResponseEntity.ok(Map.of("success", true, "message", "Password changed."));
    }

    @GetMapping("/dashboard")
    public ResponseEntity<?> dashboard(@AuthenticationPrincipal Admin admin) {
        long totalUsers = userRepository.count();
        long totalDevices = deviceRepository.count();
        long pendingReports = reportRepository.countByStatus("PENDING");

        return ResponseEntity.ok(Map.of("success", true, "data", Map.of(
                "totalUsers", totalUsers,
                "totalDevices", totalDevices,
                "pendingReports", pendingReports)));
    }

    @GetMapping("/activity")
    public ResponseEntity<?> activity(@AuthenticationPrincipal Admin admin,
            @RequestParam(defaultValue = "7") int days) {
        List<Map<String, Object>> data = new java.util.ArrayList<>();
        for (int i = days - 1; i >= 0; i--) {
            Instant start = Instant.now().minus(i, ChronoUnit.DAYS).truncatedTo(ChronoUnit.DAYS);
            Instant end = start.plus(1, ChronoUnit.DAYS);
            long count = messageRepository.countByCreatedAtBetween(start, end);
            data.add(Map.of("date", start.toString(), "count", count));
        }
        return ResponseEntity.ok(Map.of("success", true, "data", data));
    }

    @GetMapping("/users")
    public ResponseEntity<?> listUsers(@AuthenticationPrincipal Admin admin,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String dir) {
        int maxSize = Math.min(size, 100);
        Sort sortOrder = dir.equalsIgnoreCase("asc") ? Sort.by(sort).ascending() : Sort.by(sort).descending();
        Pageable pageable = PageRequest.of(page, maxSize, sortOrder);

        if (q != null && !q.isBlank()) {
            var pageResult = userRepository.findByUsernameContainingIgnoreCase(q.trim(), pageable);
            if (pageResult == null) {
                return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(List.of(), 0, 0, 0, 0)));
            }
            var list = pageResult.getContent().stream().map(u -> Map.<String, Object>of(
                    "id", u.getId().toString(),
                    "username", u.getUsername(),
                    "email", u.getEmail(),
                    "displayName", u.getDisplayName(),
                    "emailVerified", u.isEmailVerified(),
                    "active", u.isActive(),
                    "createdAt", u.getCreatedAt().toString())).toList();
            return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(list,
                    pageResult.getNumber(), pageResult.getSize(),
                    pageResult.getTotalElements(), pageResult.getTotalPages())));
        }

        var pageResult = userRepository.findAll(pageable);
        if (pageResult == null) {
            return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(List.of(), 0, 0, 0, 0)));
        }
        var list = pageResult.getContent().stream().map(u -> Map.<String, Object>of(
                "id", u.getId().toString(),
                "username", u.getUsername(),
                "email", u.getEmail(),
                "displayName", u.getDisplayName(),
                "emailVerified", u.isEmailVerified(),
                "active", u.isActive(),
                "createdAt", u.getCreatedAt().toString())).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(list,
                pageResult.getNumber(), pageResult.getSize(),
                pageResult.getTotalElements(), pageResult.getTotalPages())));
    }

    @PutMapping("/users/{id}/suspend")
    public ResponseEntity<?> suspendUser(@AuthenticationPrincipal Admin admin,
            @PathVariable UUID id,
            HttpServletRequest request) {
        var opt = userRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        User user = opt.get();
        user.setActive(!user.isActive());
        userRepository.save(user);

        if (!user.isActive()) {
            sessionRepository.deleteByUserId(id);
        }

        auditService.log(admin, user.isActive() ? "UNSUSPEND_USER" : "SUSPEND_USER", "User", id, "",
                request.getRemoteAddr());

        return ResponseEntity.ok(Map.of("success", true, "data", UserDto.fromEntity(user)));
    }


    @DeleteMapping("/users/{id}")
    public ResponseEntity<?> deleteUser(@AuthenticationPrincipal Admin admin,
            @PathVariable UUID id,
            HttpServletRequest request) {
        var opt = userRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "User not found."));
        }

        sessionRepository.deleteByUserId(id);
        userRepository.deleteById(id);

        auditService.log(admin, "DELETE_USER", "User", id, "", request.getRemoteAddr());

        return ResponseEntity.ok(Map.of("success", true, "message", "User deleted."));
    }

    @GetMapping("/devices")
    public ResponseEntity<?> listAllDevices(@AuthenticationPrincipal Admin admin,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String dir) {
        int maxSize = Math.min(size, 100);
        Sort sortOrder = dir.equalsIgnoreCase("asc") ? Sort.by(sort).ascending() : Sort.by(sort).descending();
        Pageable pageable = PageRequest.of(page, maxSize, sortOrder);

        var pageResult = deviceRepository.findAll(pageable);
        if (pageResult == null) {
            return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(List.of(), 0, 0, 0, 0)));
        }
        var list = pageResult.getContent().stream().map(d -> Map.<String, Object>of(
                "id", d.getId().toString(),
                "deviceUuid", d.getDeviceUuid(),
                "deviceName", d.getDeviceName(),
                "userId", d.getUser().getId().toString(),
                "userName", d.getUser().getDisplayName(),
                "trusted", d.isTrusted(),
                "lastSeen", d.getLastSeen() != null ? d.getLastSeen().toString() : null,
                "createdAt", d.getCreatedAt().toString())).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(list,
                pageResult.getNumber(), pageResult.getSize(),
                pageResult.getTotalElements(), pageResult.getTotalPages())));
    }

    @DeleteMapping("/devices/{id}")
    public ResponseEntity<?> forceRemoveDevice(@AuthenticationPrincipal Admin admin,
            @PathVariable UUID id,
            HttpServletRequest request) {
        var opt = deviceRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Device not found."));
        }

        sessionService.revokeByDeviceId(id);
        deviceRepository.deleteById(id);

        auditService.log(admin, "REMOVE_DEVICE", "Device", id, "", request.getRemoteAddr());

        return ResponseEntity.ok(Map.of("success", true, "message", "Device removed."));
    }

    @GetMapping("/reports")
    public ResponseEntity<?> listReports(@AuthenticationPrincipal Admin admin,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String dir) {
        int maxSize = Math.min(size, 100);
        Sort sortOrder = dir.equalsIgnoreCase("asc") ? Sort.by(sort).ascending() : Sort.by(sort).descending();
        Pageable pageable = PageRequest.of(page, maxSize, sortOrder);

        PageDto<Map<String, Object>> pageResult;
        if (status != null && !status.isBlank()) {
            var reportPage = reportRepository.findByStatus(status.trim().toUpperCase(), pageable);
            if (reportPage == null) {
                reportPage = Page.empty();
            }
            var list = reportPage.getContent().stream().map(this::reportToDto).toList();
            pageResult = new PageDto<>(list, reportPage.getNumber(), reportPage.getSize(),
                    reportPage.getTotalElements(), reportPage.getTotalPages());
        } else {
            var reportPage = reportRepository.findAll(pageable);
            if (reportPage == null) {
                reportPage = Page.empty();
            }
            var list = reportPage.getContent().stream().map(this::reportToDto).toList();
            pageResult = new PageDto<>(list, reportPage.getNumber(), reportPage.getSize(),
                    reportPage.getTotalElements(), reportPage.getTotalPages());
        }

        return ResponseEntity.ok(Map.of("success", true, "data", pageResult));
    }

    @PutMapping("/reports/{id}/review")
    public ResponseEntity<?> reviewReport(@AuthenticationPrincipal Admin admin,
            @PathVariable UUID id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        var opt = reportRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Report not found."));
        }

        var report = opt.get();
        String status = body.getOrDefault("status", "RESOLVED");
        report.setStatus(status);
        report.setReviewedBy(admin);
        report.setReviewedAt(Instant.now());
        reportRepository.save(report);

        auditService.log(admin, "REVIEW_REPORT", "Report", id, "", request.getRemoteAddr());

        return ResponseEntity.ok(Map.of("success", true, "data", reportToDto(report)));
    }

    @GetMapping("/message-reports")
    public ResponseEntity<?> listMessageReports(@AuthenticationPrincipal Admin admin,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int maxSize = Math.min(size, 100);
        Pageable pageable = PageRequest.of(page, maxSize, Sort.by("createdAt").descending());

        Page<MessageReport> reportPage = (status != null && !status.isBlank())
                ? messageReportRepository.findByStatus(status.trim().toUpperCase(), pageable)
                : messageReportRepository.findAll(pageable);

        var list = reportPage.getContent().stream().map(this::messageReportToDto).toList();
        PageDto<Map<String, Object>> pageResult = new PageDto<>(list, reportPage.getNumber(),
                reportPage.getSize(), reportPage.getTotalElements(), reportPage.getTotalPages());

        return ResponseEntity.ok(Map.of("success", true, "data", pageResult));
    }

    @PutMapping("/message-reports/{id}/resolve")
    public ResponseEntity<?> resolveMessageReport(@AuthenticationPrincipal Admin admin,
            @PathVariable UUID id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        var opt = messageReportRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Report not found."));
        }

        MessageReport report = opt.get();
        report.setStatus(body.getOrDefault("status", "RESOLVED"));
        report.setResolution(body.get("resolution"));
        report.setResolvedBy(admin.getUser());
        report.setResolvedAt(Instant.now());
        messageReportRepository.save(report);

        auditService.log(admin, "RESOLVE_MESSAGE_REPORT", "MessageReport", id,
                body.getOrDefault("status", "RESOLVED"), request.getRemoteAddr());

        return ResponseEntity.ok(Map.of("success", true, "data", messageReportToDto(report)));
    }

    private Map<String, Object> messageReportToDto(MessageReport report) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", report.getId().toString());
        map.put("type", "MESSAGE");
        map.put("messageId", report.getMessage() != null ? report.getMessage().getId().toString() : null);
        map.put("conversationId", report.getMessage() != null ? report.getMessage().getConversationId().toString() : null);
        map.put("reporter", report.getReporter() != null ? report.getReporter().getUsername() : "unknown");
        map.put("reason", report.getReason());
        map.put("description", report.getDescription());
        map.put("status", report.getStatus());
        map.put("resolution", report.getResolution());
        map.put("createdAt", report.getCreatedAt() != null ? report.getCreatedAt().toString() : null);
        map.put("resolvedAt", report.getResolvedAt() != null ? report.getResolvedAt().toString() : null);
        return map;
    }

    @GetMapping("/logs")
    public ResponseEntity<?> getLogs(@AuthenticationPrincipal Admin admin,
            @RequestParam(required = false) String filter,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String dir) {
        int maxSize = Math.min(size, 100);
        Sort sortOrder = dir.equalsIgnoreCase("asc") ? Sort.by(sort).ascending() : Sort.by(sort).descending();
        Pageable pageable = PageRequest.of(page, maxSize, sortOrder);

        Instant from;
        if ("today".equals(filter)) {
            from = Instant.now().truncatedTo(ChronoUnit.DAYS);
        } else if ("week".equals(filter)) {
            from = Instant.now().minus(7, ChronoUnit.DAYS);
        } else {
            from = Instant.now().minus(30, ChronoUnit.DAYS);
        }

        var pageResult = auditLogRepository.findByCreatedAtBetweenOrderByCreatedAtDesc(from, Instant.now(), pageable);
        if (pageResult == null) {
            return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(List.of(), 0, 0, 0, 0)));
        }
        var list = pageResult.getContent().stream().map(log -> Map.<String, Object>of(
                "id", log.getId().toString(),
                "action", log.getAction(),
                "entity", log.getEntity(),
                "entityId", log.getEntityId() != null ? log.getEntityId().toString() : null,
                "ipAddress", log.getIpAddress(),
                "createdAt", log.getCreatedAt().toString())).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", new PageDto<>(list,
                pageResult.getNumber(), pageResult.getSize(),
                pageResult.getTotalElements(), pageResult.getTotalPages())));
    }

    private Map<String, Object> reportToDto(Report report) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", report.getId().toString());
        dto.put("reporter", report.getReporter().getDisplayName());
        dto.put("reportedUser", report.getReportedUser().getDisplayName());
        dto.put("reasonCategory", report.getReasonCategory());
        dto.put("description", report.getDescription());
        dto.put("status", report.getStatus());
        dto.put("createdAt", report.getCreatedAt().toString());
        if (report.getReviewedBy() != null) {
            dto.put("reviewedBy", report.getReviewedBy().getUser().getDisplayName());
            dto.put("reviewedAt", report.getReviewedAt().toString());
        }
        return dto;
    }
}