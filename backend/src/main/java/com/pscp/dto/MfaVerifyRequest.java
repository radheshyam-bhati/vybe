package com.pscp.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class MfaVerifyRequest {

    @NotBlank
    @Size(min = 6, max = 6)
    @Pattern(regexp = "\\d{6}")
    private String code;

    private String secret;

    public MfaVerifyRequest() {}

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getSecret() { return secret; }
    public void setSecret(String secret) { this.secret = secret; }
}
