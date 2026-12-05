package com.pscp.dto;

import java.util.UUID;

public class SearchUserDto {

    private UUID id;
    private String username;
    private String displayName;
    private String avatarUrl;
    private boolean isFriend;
    private boolean hasPendingRequest;

    public SearchUserDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getAvatarUrl() { return avatarUrl; }
    public void setAvatarUrl(String avatarUrl) { this.avatarUrl = avatarUrl; }
    public boolean isFriend() { return isFriend; }
    public void setFriend(boolean friend) { isFriend = friend; }
    public boolean isHasPendingRequest() { return hasPendingRequest; }
    public void setHasPendingRequest(boolean hasPendingRequest) { this.hasPendingRequest = hasPendingRequest; }
}
