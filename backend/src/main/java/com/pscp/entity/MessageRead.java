package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "message_reads")
public class MessageRead {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "message_id", nullable = false)
    private Message message;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, updatable = false)
    private Instant readAt;

    @PrePersist
    protected void onCreate() {
        readAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Message getMessage() { return message; }
    public void setMessage(Message message) { this.message = message; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public Instant getReadAt() { return readAt; }
    public void setReadAt(Instant readAt) { this.readAt = readAt; }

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
