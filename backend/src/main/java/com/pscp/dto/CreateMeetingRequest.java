package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class CreateMeetingRequest {

    private String title;
    private Instant startTime;
    private UUID conversationId;
    private Boolean instant;

    public CreateMeetingRequest() {}

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Instant getStartTime() { return startTime; }
    public void setStartTime(Instant startTime) { this.startTime = startTime; }
    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }
    public Boolean getInstant() { return instant; }
    public void setInstant(Boolean instant) { this.instant = instant; }
}
