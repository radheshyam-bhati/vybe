package com.pscp.dto;

import com.pscp.validation.InputSanitizer;
import com.pscp.validation.ValidEmail;
import jakarta.validation.constraints.NotBlank;

public class ResendVerificationRequest {

    @NotBlank
    @ValidEmail
    private String email;

    public ResendVerificationRequest() {}

    public String getEmail() { return email; }

    public void setEmail(String email) {
        this.email = email != null ? InputSanitizer.sanitizeEmail(email) : null;
    }
}
