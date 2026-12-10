package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class ReportDto {

    private UUID id;
    private UUID reporterId;
    private UUID reportedId;
    private UserDto reporter;
    private UserDto reportedUser;
    private String reason;
    private String reasonCategory;
    private String description;
    private String status;
    private UUID reviewedBy;
    private Instant reviewedAt;
    private Instant createdAt;

    public ReportDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getReporterId() { return reporterId; }
    public void setReporterId(UUID reporterId) { this.reporterId = reporterId; }
    public UUID getReportedId() { return reportedId; }
    public void setReportedId(UUID reportedId) { this.reportedId = reportedId; }
    public UserDto getReporter() { return reporter; }
    public void setReporter(UserDto reporter) { this.reporter = reporter; }
    public UserDto getReportedUser() { return reportedUser; }
    public void setReportedUser(UserDto reportedUser) { this.reportedUser = reportedUser; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getReasonCategory() { return reasonCategory; }
    public void setReasonCategory(String reasonCategory) { this.reasonCategory = reasonCategory; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public UUID getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(UUID reviewedBy) { this.reviewedBy = reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(Instant reviewedAt) { this.reviewedAt = reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
