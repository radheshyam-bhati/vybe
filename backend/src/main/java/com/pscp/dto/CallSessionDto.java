package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class CallSessionDto {

    private UUID id;
    private UUID conversationId;
    private UUID callerId;
    private String callType;
    private Instant startedAt;
    private Instant endedAt;
    private Integer durationSeconds;

    public CallSessionDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }
    public UUID getCallerId() { return callerId; }
    public void setCallerId(UUID callerId) { this.callerId = callerId; }
    public String getCallType() { return callType; }
    public void setCallType(String callType) { this.callType = callType; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public void setEndedAt(Instant endedAt) { this.endedAt = endedAt; }
    public Integer getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(Integer durationSeconds) { this.durationSeconds = durationSeconds; }
}
