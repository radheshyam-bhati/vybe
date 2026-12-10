package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "call_sessions")
public class CallSession {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "caller_id", nullable = false)
    private User caller;

    @Column(nullable = false, length = 20)
    private String callType;

    @Column(length = 20)
    private String status = "INITIATED";

    @Column(nullable = false, updatable = false)
    private Instant startedAt;

    private Instant endedAt;

    private Integer durationSeconds;

    @PrePersist
    protected void onCreate() {
        if (startedAt == null) startedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Conversation getConversation() { return conversation; }
    public void setConversation(Conversation conversation) { this.conversation = conversation; }
    public User getCaller() { return caller; }
    public void setCaller(User caller) { this.caller = caller; }
    public String getCallType() { return callType; }
    public void setCallType(String callType) { this.callType = callType; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public void setEndedAt(Instant endedAt) { this.endedAt = endedAt; }
    public Integer getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(Integer durationSeconds) { this.durationSeconds = durationSeconds; }

    // UUID convenience accessors used by the service layer.
    public UUID getConversationId() { return conversation != null ? conversation.getId() : null; }
    public void setConversationId(UUID conversationId) {
        if (conversationId == null) { this.conversation = null; return; }
        Conversation c = new Conversation();
        c.setId(conversationId);
        this.conversation = c;
    }
    public UUID getCallerId() { return caller != null ? caller.getId() : null; }
    public void setCallerId(UUID callerId) {
        if (callerId == null) { this.caller = null; return; }
        User u = new User();
        u.setId(callerId);
        this.caller = u;
    }
}
