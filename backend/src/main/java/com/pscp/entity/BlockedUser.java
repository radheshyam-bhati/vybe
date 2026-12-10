package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "blocked_users")
public class BlockedUser {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "blocker_id", nullable = false)
    private User blocker;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "blocked_id", nullable = false)
    private User blocked;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public User getBlocker() { return blocker; }
    public void setBlocker(User blocker) { this.blocker = blocker; }
    public User getBlocked() { return blocked; }
    public void setBlocked(User blocked) { this.blocked = blocked; }
    public Instant getCreatedAt() { return createdAt; }

    // UUID convenience accessors used by the service layer.
    public UUID getBlockerId() { return blocker != null ? blocker.getId() : null; }
    public void setBlockerId(UUID blockerId) {
        if (blockerId == null) { this.blocker = null; return; }
        User u = new User();
        u.setId(blockerId);
        this.blocker = u;
    }
    public UUID getBlockedId() { return blocked != null ? blocked.getId() : null; }
    public void setBlockedId(UUID blockedId) {
        if (blockedId == null) { this.blocked = null; return; }
        User u = new User();
        u.setId(blockedId);
        this.blocked = u;
    }
}
