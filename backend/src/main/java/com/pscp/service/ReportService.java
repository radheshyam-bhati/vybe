package com.pscp.service;

import com.pscp.dto.ReportCreateRequest;
import com.pscp.dto.ReportDto;
import com.pscp.entity.Report;
import com.pscp.repository.ReportRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class ReportService {

    private final ReportRepository reportRepository;

    public ReportService(ReportRepository reportRepository) {
        this.reportRepository = reportRepository;
    }

    public ReportDto createReport(UUID reporterId, ReportCreateRequest request) {
        Report report = new Report();
        report.setReporterId(reporterId);
        report.setReportedId(request.getReportedId());
        report.setReason(request.getReason());
        report.setDescription(request.getDescription());
        report.setStatus("PENDING");

        Report saved = reportRepository.save(report);
        return toDto(saved);
    }

    /**
     * Overload kept for the controller's positional-argument call style.
     */
    public Report createReport(UUID reporterId, UUID reportedId, String reasonCategory, String description) {
        ReportCreateRequest request = new ReportCreateRequest();
        request.setReportedUserId(reportedId);
        request.setReasonCategory(reasonCategory);
        request.setDescription(description);
        Report report = new Report();
        report.setReporterId(reporterId);
        report.setReportedId(reportedId);
        report.setReason(request.getReason());
        report.setDescription(description);
        report.setStatus("PENDING");
        return reportRepository.save(report);
    }

    public List<ReportDto> getMyReports(UUID reporterId) {
        return reportRepository.findByReporterId(reporterId)
                .stream().map(this::toDto).toList();
    }

    public List<ReportDto> getReportsAgainstMe(UUID userId) {
        return reportRepository.findByReportedId(userId)
                .stream().map(this::toDto).toList();
    }

    // Admin methods
    public Page<com.pscp.dto.ReportDto> getAllReports(String status, Pageable pageable) {
        return reportRepository.findByStatusOrderByCreatedAtDesc(status, pageable)
                .map(this::toDto);
    }

    public Optional<ReportDto> getReport(UUID reportId) {
        return reportRepository.findById(reportId).map(this::toDto);
    }

    @Transactional
    public ReportDto reviewReport(UUID reportId, String status, UUID reviewerId) {
        Report report = reportRepository.findById(reportId)
                .orElseThrow(() -> new IllegalArgumentException("Report not found"));

        report.setStatus(status);
        report.setReviewedBy(reviewerId);
        report.setReviewedAt(java.time.Instant.now());
        report = reportRepository.save(report);
        return toDto(report);
    }

    public long countByStatus(String status) {
        return reportRepository.countByStatus(status);
    }

    private ReportDto toDto(Report report) {
        ReportDto dto = new ReportDto();
        dto.setId(report.getId());
        dto.setReporterId(report.getReporterId());
        dto.setReportedId(report.getReportedId());
        dto.setReason(report.getReason());
        dto.setDescription(report.getDescription());
        dto.setStatus(report.getStatus());
        dto.setReviewedBy(report.getReviewedById());
        dto.setReviewedAt(report.getReviewedAt());
        dto.setCreatedAt(report.getCreatedAt());
        return dto;
    }
}