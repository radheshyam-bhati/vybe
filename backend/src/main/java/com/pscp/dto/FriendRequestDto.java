package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class FriendRequestDto {

    private UUID id;
    private UserDto sender;
    private UserDto receiver;
    private String status;
    private Instant createdAt;

    public FriendRequestDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UserDto getSender() { return sender; }
    public void setSender(UserDto sender) { this.sender = sender; }
    public UserDto getReceiver() { return receiver; }
    public void setReceiver(UserDto receiver) { this.receiver = receiver; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
