package com.pscp.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class ConversationDto {

    private UUID id;
    private String name;
    private boolean isGroup;
    private boolean isDm;
    private List<UserDto> members;
    private MessageDto lastMessage;
    private int unreadCount;
    private int disappearTimer;
    private Instant createdAt;

    public ConversationDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public boolean isGroup() { return isGroup; }
    public void setGroup(boolean group) { isGroup = group; }
    public boolean isDm() { return isDm; }
    public void setDm(boolean dm) { isDm = dm; }
    public List<UserDto> getMembers() { return members; }
    public void setMembers(List<UserDto> members) { this.members = members; }
    public MessageDto getLastMessage() { return lastMessage; }
    public void setLastMessage(MessageDto lastMessage) { this.lastMessage = lastMessage; }
    public int getUnreadCount() { return unreadCount; }
    public void setUnreadCount(int unreadCount) { this.unreadCount = unreadCount; }
    public int getDisappearTimer() { return disappearTimer; }
    public void setDisappearTimer(int disappearTimer) { this.disappearTimer = disappearTimer; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
