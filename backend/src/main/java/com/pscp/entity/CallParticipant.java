package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "call_participants")
public class CallParticipant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "call_session_id", nullable = false)
    private CallSession callSession;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, updatable = false)
    private Instant joinedAt;

    private Instant leftAt;

    @Column(nullable = false)
    private boolean muted = false;

    @Column(nullable = false)
    private boolean videoEnabled = true;

    @PrePersist
    protected void onCreate() {
        if (joinedAt == null) joinedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public CallSession getCallSession() { return callSession; }
    public void setCallSession(CallSession callSession) { this.callSession = callSession; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public Instant getJoinedAt() { return joinedAt; }
    public void setJoinedAt(Instant joinedAt) { this.joinedAt = joinedAt; }
    public Instant getLeftAt() { return leftAt; }
    public void setLeftAt(Instant leftAt) { this.leftAt = leftAt; }
    public boolean isMuted() { return muted; }
    public void setMuted(boolean muted) { this.muted = muted; }
    public boolean isVideoEnabled() { return videoEnabled; }
    public void setVideoEnabled(boolean videoEnabled) { this.videoEnabled = videoEnabled; }

    // UUID convenience accessors used by the service layer.
    public UUID getCallSessionId() { return callSession != null ? callSession.getId() : null; }
    public void setCallSessionId(UUID callSessionId) {
        if (callSessionId == null) { this.callSession = null; return; }
        CallSession c = new CallSession();
        c.setId(callSessionId);
        this.callSession = c;
    }
    public UUID getUserId() { return user != null ? user.getId() : null; }
    public void setUserId(UUID userId) {
        if (userId == null) { this.user = null; return; }
        User u = new User();
        u.setId(userId);
        this.user = u;
    }
}
