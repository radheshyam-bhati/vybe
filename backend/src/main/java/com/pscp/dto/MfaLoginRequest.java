package com.pscp.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class MfaLoginRequest {

    @NotBlank
    private String mfaToken;

    @NotBlank
    @Size(min = 6, max = 6)
    @Pattern(regexp = "\\d{6}")
    private String code;

    private boolean trustDevice;

    public MfaLoginRequest() {}

    public String getMfaToken() { return mfaToken; }
    public void setMfaToken(String mfaToken) { this.mfaToken = mfaToken; }
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public boolean isTrustDevice() { return trustDevice; }
    public void setTrustDevice(boolean trustDevice) { this.trustDevice = trustDevice; }
}
