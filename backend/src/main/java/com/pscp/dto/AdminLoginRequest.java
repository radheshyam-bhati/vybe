package com.pscp.dto;

import com.pscp.validation.InputSanitizer;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AdminLoginRequest {

    @NotBlank
    @Size(min = 1, max = 255)
    private String username;

    @NotBlank
    @Size(min = 1, max = 128)
    private String password;

    public AdminLoginRequest() {}

    public String getUsername() { return username; }

    public void setUsername(String username) {
        this.username = username != null ? InputSanitizer.sanitize(username.trim()) : null;
    }

    public String getPassword() { return password; }

    public void setPassword(String password) {
        this.password = password;
    }
}
