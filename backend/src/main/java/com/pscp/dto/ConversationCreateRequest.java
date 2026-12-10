package com.pscp.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.UUID;

public class ConversationCreateRequest {

    private UUID userId;
    private List<UUID> memberIds;
    private String name;

    @JsonProperty("isGroup")
    private boolean isGroup;

    public ConversationCreateRequest() {}

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public List<UUID> getMemberIds() { return memberIds; }
    public void setMemberIds(List<UUID> memberIds) { this.memberIds = memberIds; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public boolean isGroup() { return isGroup; }
    public void setGroup(boolean group) { isGroup = group; }

    // Aliases used by the service layer.
    public UUID getCreatorId() { return userId; }
    public void setCreatorId(UUID creatorId) { this.userId = creatorId; }
    public List<UUID> getUserIds() { return memberIds; }
    public void setUserIds(List<UUID> userIds) { this.memberIds = userIds; }
}
