package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class ReportDto {

    private UUID id;
    private UserDto reporter;
    private UserDto reportedUser;
    private String reasonCategory;
    private String description;
    private String status;
    private Instant createdAt;

    public ReportDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UserDto getReporter() { return reporter; }
    public void setReporter(UserDto reporter) { this.reporter = reporter; }
    public UserDto getReportedUser() { return reportedUser; }
    public void setReportedUser(UserDto reportedUser) { this.reportedUser = reportedUser; }
    public String getReasonCategory() { return reasonCategory; }
    public void setReasonCategory(String reasonCategory) { this.reasonCategory = reasonCategory; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
