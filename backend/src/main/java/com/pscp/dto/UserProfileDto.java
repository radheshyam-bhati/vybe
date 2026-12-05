package com.pscp.dto;

import java.time.Instant;

public class UserProfileDto extends UserDto {

    private String email;
    private boolean isEmailVerified;
    private Instant createdAt;

    public UserProfileDto() {}

    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public boolean isEmailVerified() { return isEmailVerified; }
    public void setEmailVerified(boolean emailVerified) { isEmailVerified = emailVerified; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
