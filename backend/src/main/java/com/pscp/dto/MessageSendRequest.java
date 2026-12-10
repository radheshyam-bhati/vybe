package com.pscp.dto;

import java.util.UUID;

public class MessageSendRequest {

    private UUID conversationId;
    private String ciphertext;
    private String iv;
    private UUID replyToMessageId;
    private String messageType;
    private Integer messageNum;
    private String ratchetKey;
    private Integer usedOpkKeyId;

    public MessageSendRequest() {}

    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }
    public String getCiphertext() { return ciphertext; }
    public void setCiphertext(String ciphertext) { this.ciphertext = ciphertext; }
    public String getIv() { return iv; }
    public void setIv(String iv) { this.iv = iv; }
    public UUID getReplyToMessageId() { return replyToMessageId; }
    public void setReplyToMessageId(UUID replyToMessageId) { this.replyToMessageId = replyToMessageId; }
    public String getMessageType() { return messageType; }
    public void setMessageType(String messageType) { this.messageType = messageType; }
    public Integer getMessageNum() { return messageNum; }
    public void setMessageNum(Integer messageNum) { this.messageNum = messageNum; }
    public String getRatchetKey() { return ratchetKey; }
    public void setRatchetKey(String ratchetKey) { this.ratchetKey = ratchetKey; }
    public Integer getUsedOpkKeyId() { return usedOpkKeyId; }
    public void setUsedOpkKeyId(Integer usedOpkKeyId) { this.usedOpkKeyId = usedOpkKeyId; }

    // Aliases used by the service layer.
    public String getMsgType() { return messageType; }
    public void setMsgType(String msgType) { this.messageType = msgType; }
    public UUID getParentMessageId() { return replyToMessageId; }
    public void setParentMessageId(UUID parentMessageId) { this.replyToMessageId = parentMessageId; }
}
