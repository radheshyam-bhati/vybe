package com.pscp.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UuidGenerator

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "group_key_bundles", indexes = {
    @Index(name = "idx_gkb_conv", columnList = "conversation_id"),
    @Index(name = "idx_gkb_sender", columnList = "sender_device_id")
})
public class GroupKeyBundle {

    @Id
    @UuidGenerator
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "conversation_id", nullable = false)
    private UUID conversationId;

    @Column(name = "sender_device_id", nullable = false)
    private UUID senderDeviceId;

    @Column(name = "encrypted_session_key", nullable = false, columnDefinition = "BYTEA")
    private byte[] encryptedSessionKey;

    @Size(max = 200)
    @Column(name = "sender_identity_key", nullable = false)
    private String senderIdentityKey;

    @Size(max = 200)
    @Column(name = "recipient_identity_key", nullable = false)
    private String recipientIdentityKey;

    @Column(name = "recipient_device_id", nullable = false)
    private UUID recipientDeviceId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    // Getters and setters
    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }

    public UUID getSenderDeviceId() { return senderDeviceId; }
    public void setSenderDeviceId(UUID senderDeviceId) { this.senderDeviceId = senderDeviceId; }

    public byte[] getEncryptedSessionKey() { return encryptedSessionKey; }
    public void setEncryptedSessionKey(byte[] encryptedSessionKey) { this.encryptedSessionKey = encryptedSessionKey; }

    public String getSenderIdentityKey() { return senderIdentityKey; }
    public void setSenderIdentityKey(String senderIdentityKey) { this.senderIdentityKey = senderIdentityKey; }

    public String getRecipientIdentityKey() { return recipientIdentityKey; }
    public void setRecipientIdentityKey(String recipientIdentityKey) { this.recipientIdentityKey = recipientIdentityKey; }

    public UUID getRecipientDeviceId() { return recipientDeviceId; }
    public void setRecipientDeviceId(UUID recipientDeviceId) { this.recipientDeviceId = recipientDeviceId; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}