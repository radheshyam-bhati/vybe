package com.pscp.dto;

import com.pscp.validation.ValidPassword;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class ResetPasswordRequest {

    @NotBlank
    @Size(min = 1, max = 1024)
    private String token;

    @NotBlank
    @ValidPassword
    private String newPassword;

    public ResetPasswordRequest() {}

    public String getToken() { return token; }

    public void setToken(String token) {
        this.token = token != null ? token.trim() : null;
    }

    public String getNewPassword() { return newPassword; }

    public void setNewPassword(String newPassword) {
        this.newPassword = newPassword;
    }
}
