package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "conversations")
public class Conversation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(length = 100)
    private String name;

    @Column(nullable = false)
    private boolean isGroup = false;

    @Column(nullable = false)
    private boolean isDm = false;

    @Column(nullable = false)
    private int disappearTimer = 0;

    @Column(name = "meeting_id")
    private UUID meetingId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
        updatedAt = Instant.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public boolean isGroup() { return isGroup; }
    public void setGroup(boolean group) { isGroup = group; }
    public boolean isDm() { return isDm; }
    public void setDm(boolean dm) { isDm = dm; }
    public int getDisappearTimer() { return disappearTimer; }
    public void setDisappearTimer(int disappearTimer) { this.disappearTimer = disappearTimer; }
    public User getCreatedBy() { return createdBy; }
    public void setCreatedBy(User createdBy) { this.createdBy = createdBy; }
    public void setCreatedBy(UUID createdById) {
        if (createdById == null) { this.createdBy = null; return; }
        User u = new User();
        u.setId(createdById);
        this.createdBy = u;
    }
    public UUID getCreatedById() { return createdBy != null ? createdBy.getId() : null; }
    public UUID getMeetingId() { return meetingId; }
    public void setMeetingId(UUID meetingId) { this.meetingId = meetingId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
