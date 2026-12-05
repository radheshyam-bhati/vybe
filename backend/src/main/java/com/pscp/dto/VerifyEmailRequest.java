package com.pscp.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class VerifyEmailRequest {

    @NotBlank
    @Size(min = 1, max = 1024)
    private String token;

    public VerifyEmailRequest() {}

    public String getToken() { return token; }

    public void setToken(String token) {
        this.token = token != null ? token.trim() : null;
    }
}
