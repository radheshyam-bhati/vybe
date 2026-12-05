package com.pscp.dto;

import com.pscp.validation.InputSanitizer;
import com.pscp.validation.ValidDisplayName;
import com.pscp.validation.ValidEmail;
import jakarta.validation.constraints.Size;

public class UpdateAdminRequest {

    @Size(min = 2, max = 100)
    @ValidDisplayName
    private String fullName;

    @ValidEmail
    private String email;

    public UpdateAdminRequest() {}

    public String getFullName() { return fullName; }

    public void setFullName(String fullName) {
        this.fullName = fullName != null ? InputSanitizer.sanitizeDisplayName(fullName) : null;
    }

    public String getEmail() { return email; }

    public void setEmail(String email) {
        this.email = email != null ? InputSanitizer.sanitizeEmail(email) : null;
    }
}
