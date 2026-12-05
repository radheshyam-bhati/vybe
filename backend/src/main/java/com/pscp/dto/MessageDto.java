package com.pscp.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class MessageDto {

    private UUID id;
    private UUID conversationId;
    private UUID senderId;
    private String senderName;
    private UUID replyToMessageId;
    private UUID threadRootMessageId;
    private String ciphertext;
    private String iv;
    private String messageType;
    private Instant createdAt;
    private List<UUID> readBy;
    private List<ReactionDto> reactions;

    public MessageDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }
    public UUID getSenderId() { return senderId; }
    public void setSenderId(UUID senderId) { this.senderId = senderId; }
    public String getSenderName() { return senderName; }
    public void setSenderName(String senderName) { this.senderName = senderName; }
    public UUID getReplyToMessageId() { return replyToMessageId; }
    public void setReplyToMessageId(UUID replyToMessageId) { this.replyToMessageId = replyToMessageId; }
    public UUID getThreadRootMessageId() { return threadRootMessageId; }
    public void setThreadRootMessageId(UUID threadRootMessageId) { this.threadRootMessageId = threadRootMessageId; }
    public String getCiphertext() { return ciphertext; }
    public void setCiphertext(String ciphertext) { this.ciphertext = ciphertext; }
    public String getIv() { return iv; }
    public void setIv(String iv) { this.iv = iv; }
    public String getMessageType() { return messageType; }
    public void setMessageType(String messageType) { this.messageType = messageType; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public List<UUID> getReadBy() { return readBy; }
    public void setReadBy(List<UUID> readBy) { this.readBy = readBy; }
    public List<ReactionDto> getReactions() { return reactions; }
    public void setReactions(List<ReactionDto> reactions) { this.reactions = reactions; }
}
