package com.pscp.dto;

public class KeyBundleResponse {

    private String identityPublicKey;
    private String identitySigningPublicKey;
    private String signedPrekey;
    private String signedPrekeySignature;
    private String oneTimePrekey;
    private String oneTimePrekeyId;

    public KeyBundleResponse() {}

    public KeyBundleResponse(String identityPublicKey, String signedPrekey,
                             String signedPrekeySignature, String oneTimePrekey) {
        this.identityPublicKey = identityPublicKey;
        this.signedPrekey = signedPrekey;
        this.signedPrekeySignature = signedPrekeySignature;
        this.oneTimePrekey = oneTimePrekey;
    }

    public String getIdentityPublicKey() { return identityPublicKey; }
    public void setIdentityPublicKey(String identityPublicKey) { this.identityPublicKey = identityPublicKey; }
    public String getIdentitySigningPublicKey() { return identitySigningPublicKey; }
    public void setIdentitySigningPublicKey(String identitySigningPublicKey) { this.identitySigningPublicKey = identitySigningPublicKey; }
    public String getSignedPrekey() { return signedPrekey; }
    public void setSignedPrekey(String signedPrekey) { this.signedPrekey = signedPrekey; }
    public String getSignedPrekeySignature() { return signedPrekeySignature; }
    public void setSignedPrekeySignature(String signedPrekeySignature) { this.signedPrekeySignature = signedPrekeySignature; }
    public String getOneTimePrekey() { return oneTimePrekey; }
    public void setOneTimePrekey(String oneTimePrekey) { this.oneTimePrekey = oneTimePrekey; }
    public String getOneTimePrekeyId() { return oneTimePrekeyId; }
    public void setOneTimePrekeyId(String oneTimePrekeyId) { this.oneTimePrekeyId = oneTimePrekeyId; }
}
