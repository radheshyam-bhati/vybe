package com.pscp.dto;

import java.time.Instant;
import java.util.UUID;

public class AdminDto {

    private UUID id;
    private UUID userId;
    private String username;
    private String email;
    private String role;
    private Instant createdAt;

    public AdminDto() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public static AdminDto fromEntity(com.pscp.entity.Admin admin) {
        AdminDto dto = new AdminDto();
        dto.setId(admin.getId());
        dto.setUserId(admin.getUser().getId());
        dto.setUsername(admin.getUser().getUsername());
        dto.setEmail(admin.getUser().getEmail());
        dto.setRole(admin.getRole());
        dto.setCreatedAt(admin.getCreatedAt());
        return dto;
    }
}
