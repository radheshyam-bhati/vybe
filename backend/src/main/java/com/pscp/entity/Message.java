package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "messages")
public class Message {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_id", nullable = false)
    private User sender;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reply_to_message_id")
    private Message replyToMessage;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "thread_root_message_id")
    private Message threadRootMessage;

    @Column(nullable = false)
    private byte[] encryptedPayload;

    private byte[] encryptedKey;

    @Column(nullable = false, length = 30)
    private String messageType = "text";

    @Column(length = 30)
    private String messageSubtype;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    private Instant editedAt;

    private Instant deletedAt;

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
    public Message getReplyToMessage() { return replyToMessage; }
    public void setReplyToMessage(Message replyToMessage) { this.replyToMessage = replyToMessage; }
    public Message getThreadRootMessage() { return threadRootMessage; }
    public void setThreadRootMessage(Message threadRootMessage) { this.threadRootMessage = threadRootMessage; }
    public byte[] getEncryptedPayload() { return encryptedPayload; }
    public void setEncryptedPayload(byte[] encryptedPayload) { this.encryptedPayload = encryptedPayload; }
    public void setEncryptedPayload(String encryptedPayload) {
        this.encryptedPayload = encryptedPayload != null
                ? encryptedPayload.getBytes(java.nio.charset.StandardCharsets.UTF_8)
                : null;
    }
    public byte[] getEncryptedKey() { return encryptedKey; }
    public void setEncryptedKey(byte[] encryptedKey) { this.encryptedKey = encryptedKey; }
    public String getMessageType() { return messageType; }
    public void setMessageType(String messageType) { this.messageType = messageType; }
    public String getMessageSubtype() { return messageSubtype; }
    public void setMessageSubtype(String messageSubtype) { this.messageSubtype = messageSubtype; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getEditedAt() { return editedAt; }
    public void setEditedAt(Instant editedAt) { this.editedAt = editedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public void setDeletedAt(Instant deletedAt) { this.deletedAt = deletedAt; }

    // UUID convenience accessors used by the service layer.
    public UUID getConversationId() { return conversation != null ? conversation.getId() : null; }
    public void setConversationId(UUID conversationId) {
        if (conversationId == null) { this.conversation = null; return; }
        Conversation c = new Conversation();
        c.setId(conversationId);
        this.conversation = c;
    }
    public UUID getSenderId() { return sender != null ? sender.getId() : null; }
    public void setSenderId(UUID senderId) {
        if (senderId == null) { this.sender = null; return; }
        User u = new User();
        u.setId(senderId);
        this.sender = u;
    }
    public UUID getParentMessageId() { return replyToMessage != null ? replyToMessage.getId() : null; }
    public void setParentMessageId(UUID parentMessageId) {
        if (parentMessageId == null) { this.replyToMessage = null; return; }
        Message m = new Message();
        m.setId(parentMessageId);
        this.replyToMessage = m;
    }
    public UUID getThreadRootId() { return threadRootMessage != null ? threadRootMessage.getId() : null; }
    public void setThreadRootId(UUID threadRootId) {
        if (threadRootId == null) { this.threadRootMessage = null; return; }
        Message m = new Message();
        m.setId(threadRootId);
        this.threadRootMessage = m;
    }
}
