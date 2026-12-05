package com.pscp.dto;

import java.util.UUID;

public class MessageReportCreateRequest {

    private UUID messageId;
    private String reason;
    private String description;

    public MessageReportCreateRequest() {}

    public UUID getMessageId() { return messageId; }
    public void setMessageId(UUID messageId) { this.messageId = messageId; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
}
