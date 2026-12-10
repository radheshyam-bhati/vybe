package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "message_reactions")
public class MessageReaction {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "message_id", nullable = false)
    private Message message;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 50)
    private String reaction;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Message getMessage() { return message; }
    public void setMessage(Message message) { this.message = message; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getReaction() { return reaction; }
    public void setReaction(String reaction) { this.reaction = reaction; }
    public Instant getCreatedAt() { return createdAt; }

    // UUID convenience accessors used by the service layer.
    public UUID getMessageId() { return message != null ? message.getId() : null; }
    public void setMessageId(UUID messageId) {
        if (messageId == null) { this.message = null; return; }
        Message m = new Message();
        m.setId(messageId);
        this.message = m;
    }
    public UUID getUserId() { return user != null ? user.getId() : null; }
    public void setUserId(UUID userId) {
        if (userId == null) { this.user = null; return; }
        User u = new User();
        u.setId(userId);
        this.user = u;
    }
}
