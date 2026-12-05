package com.pscp.dto;

import java.util.UUID;

public class CallInviteRequest {

    private UUID conversationId;
    private String callType;

    public CallInviteRequest() {}

    public UUID getConversationId() { return conversationId; }
    public void setConversationId(UUID conversationId) { this.conversationId = conversationId; }
    public String getCallType() { return callType; }
    public void setCallType(String callType) { this.callType = callType; }
}
