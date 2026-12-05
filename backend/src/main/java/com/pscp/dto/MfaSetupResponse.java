package com.pscp.dto;

public class MfaSetupResponse {

    private String secret;
    private String qrCodeUri;
    private String qrCodeBase64;

    public MfaSetupResponse() {}

    public MfaSetupResponse(String secret, String qrCodeUri, String qrCodeBase64) {
        this.secret = secret;
        this.qrCodeUri = qrCodeUri;
        this.qrCodeBase64 = qrCodeBase64;
    }

    public String getSecret() { return secret; }
    public void setSecret(String secret) { this.secret = secret; }
    public String getQrCodeUri() { return qrCodeUri; }
    public void setQrCodeUri(String qrCodeUri) { this.qrCodeUri = qrCodeUri; }
    public String getQrCodeBase64() { return qrCodeBase64; }
    public void setQrCodeBase64(String qrCodeBase64) { this.qrCodeBase64 = qrCodeBase64; }
}
