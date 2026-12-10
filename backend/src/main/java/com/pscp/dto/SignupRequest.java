package com.pscp.dto;

import com.pscp.validation.InputSanitizer;
import com.pscp.validation.ValidDisplayName;
import com.pscp.validation.ValidEmail;
import com.pscp.validation.ValidPassword;
import com.pscp.validation.ValidSignupRequest;
import com.pscp.validation.ValidUsername;
import jakarta.validation.constraints.NotBlank;

@ValidSignupRequest
public class SignupRequest {

    @NotBlank
    @ValidEmail
    private String email;

    @NotBlank
    @ValidUsername
    private String username;

    @NotBlank
    @ValidPassword
    private String password;

    @ValidDisplayName
    private String displayName;

    private String inviteToken;

    public SignupRequest() {}

    public String getEmail() { return email; }

    public void setEmail(String email) {
        this.email = email != null ? InputSanitizer.sanitizeEmail(email) : null;
    }

    public String getUsername() { return username; }

    public void setUsername(String username) {
        this.username = username != null ? InputSanitizer.sanitizeUsername(username) : null;
    }

    public String getPassword() { return password; }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getDisplayName() { return displayName; }

    public void setDisplayName(String displayName) {
        this.displayName = displayName != null ? InputSanitizer.sanitizeDisplayName(displayName) : null;
    }

    public String getInviteToken() { return inviteToken; }

    public void setInviteToken(String inviteToken) {
        this.inviteToken = inviteToken != null ? inviteToken.trim() : null;
    }
}
