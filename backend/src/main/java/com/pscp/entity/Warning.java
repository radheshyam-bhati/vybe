package com.pscp.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UuidGenerator;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "warnings", indexes = {
    @Index(name = "idx_warn_user", columnList = "user_id"),
    @Index(name = "idx_warn_moderator", columnList = "moderator_id"),
    @Index(name = "idx_warn_created", columnList = "created_at")
})
public class Warning {

    @Id
    @UuidGenerator
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "moderator_id", nullable = false)
    private UUID moderatorId;

    @Size(max = 20)
    @Column(name = "reason", nullable = false)
    private String reason; // SPAM, HARASSMENT, CONTENT_POLICY, etc.

    @Size(max = 2000)
    @Column(name = "details")
    private String details;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    // Getters and setters
    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }

    public UUID getModeratorId() { return moderatorId; }
    public void setModeratorId(UUID moderatorId) { this.moderatorId = moderatorId; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }

    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}