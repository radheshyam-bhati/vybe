package com.pscp.dto;

import java.util.UUID;

public class ReportCreateRequest {

    private UUID reportedUserId;
    private String reasonCategory;
    private String description;

    public ReportCreateRequest() {}

    public UUID getReportedUserId() { return reportedUserId; }
    public void setReportedUserId(UUID reportedUserId) { this.reportedUserId = reportedUserId; }
    public String getReasonCategory() { return reasonCategory; }
    public void setReasonCategory(String reasonCategory) { this.reasonCategory = reasonCategory; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    // Aliases used by the service layer.
    public UUID getReportedId() { return reportedUserId; }
    public void setReportedId(UUID reportedId) { this.reportedUserId = reportedId; }
    public String getReason() { return reasonCategory; }
    public void setReason(String reason) { this.reasonCategory = reason; }
}
