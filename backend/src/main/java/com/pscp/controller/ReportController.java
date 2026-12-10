package com.pscp.controller;

import com.pscp.dto.MessageReportCreateRequest;
import com.pscp.dto.ReportCreateRequest;
import com.pscp.dto.ReportDto;
import com.pscp.dto.UserDto;
import com.pscp.entity.Message;
import com.pscp.entity.MessageReport;
import com.pscp.entity.Report;
import com.pscp.repository.MessageReportRepository;
import com.pscp.repository.MessageRepository;
import com.pscp.service.ReportService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Reports", description = "Submit and manage user reports and message reports")
@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportService reportService;
    private final UserSessionExtractor sessionExtractor;
    private final MessageReportRepository messageReportRepository;
    private final MessageRepository messageRepository;

    public ReportController(ReportService reportService,
                             UserSessionExtractor sessionExtractor,
                             MessageReportRepository messageReportRepository,
                             MessageRepository messageRepository) {
        this.reportService = reportService;
        this.sessionExtractor = sessionExtractor;
        this.messageReportRepository = messageReportRepository;
        this.messageRepository = messageRepository;
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> createReport(@Valid @RequestBody ReportCreateRequest request,
                                           HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        if (request.getReportedUserId() == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Reported user ID is required."));
        }

        if (request.getReasonCategory() == null || request.getReasonCategory().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Reason category is required."));
        }

        if (userOpt.get().getId().equals(request.getReportedUserId())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Cannot report yourself."));
        }

        try {
            Report report = reportService.createReport(
                    userOpt.get().getId(),
                    request.getReportedUserId(),
                    request.getReasonCategory(),
                    request.getDescription() != null ? request.getDescription() : ""
            );

            ReportDto dto = new ReportDto();
            dto.setId(report.getId());
            dto.setReporter(UserDto.fromEntity(report.getReporter()));
            dto.setReportedUser(UserDto.fromEntity(report.getReportedUser()));
            dto.setReasonCategory(report.getReasonCategory());
            dto.setDescription(report.getDescription());
            dto.setStatus(report.getStatus());
            dto.setCreatedAt(report.getCreatedAt());

            return ResponseEntity.ok(Map.of("success", true, "data", dto, "message", "Report submitted."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/message")
    public ResponseEntity<?> reportMessage(@Valid @RequestBody MessageReportCreateRequest request,
                                            HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        if (request.getMessageId() == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Message ID is required."));
        }

        if (request.getReason() == null || request.getReason().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Reason is required."));
        }

        Message message = messageRepository.findById(request.getMessageId()).orElse(null);

        MessageReport report = new MessageReport();
        report.setMessage(message);
        report.setReporter(userOpt.get());
        report.setReason(request.getReason());
        report.setDescription(request.getDescription());
        report.setStatus("PENDING");
        report = messageReportRepository.save(report);

        return ResponseEntity.ok(Map.of("success", true, "data", messageReportToMap(report), "message", "Message reported."));
    }

    // Message-report review lives under /api/admin/message-reports (admin
    // session required). The previous /admin/* routes here were reachable by
    // any authenticated user and have been removed.

    private Map<String, Object> messageReportToMap(MessageReport report) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", report.getId().toString());
        map.put("messageId", report.getMessage() != null ? report.getMessage().getId().toString() : null);
        map.put("reporterId", report.getReporter().getId().toString());
        map.put("reporterName", report.getReporter().getDisplayName());
        map.put("reason", report.getReason());
        map.put("description", report.getDescription());
        map.put("status", report.getStatus());
        map.put("createdAt", report.getCreatedAt().toString());
        if (report.getResolvedBy() != null) {
            map.put("resolvedBy", report.getResolvedBy().getId().toString());
            map.put("resolvedAt", report.getResolvedAt().toString());
        }
        map.put("resolution", report.getResolution());
        return map;
    }
}
