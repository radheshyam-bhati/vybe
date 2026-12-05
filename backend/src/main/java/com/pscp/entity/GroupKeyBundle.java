package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "group_key_bundles")
public class GroupKeyBundle {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_id", nullable = false)
    private User sender;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String encryptedSessionKey;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recipient_device_id", nullable = false)
    private Device recipientDevice;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Conversation getConversation() { return conversation; }
    public void setConversation(Conversation conversation) { this.conversation = conversation; }
    public User getSender() { return sender; }
    public void setSender(User sender) { this.sender = sender; }
    public String getEncryptedSessionKey() { return encryptedSessionKey; }
    public void setEncryptedSessionKey(String encryptedSessionKey) { this.encryptedSessionKey = encryptedSessionKey; }
    public Device getRecipientDevice() { return recipientDevice; }
    public void setRecipientDevice(Device recipientDevice) { this.recipientDevice = recipientDevice; }
    public Instant getCreatedAt() { return createdAt; }
}
