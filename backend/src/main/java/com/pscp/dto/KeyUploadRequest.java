package com.pscp.dto;

public class KeyUploadRequest {

    private String identityPublicKey;
    private String identitySigningPublicKey;
    private String signedPrekey;
    private String signedPrekeySignature;
    private String[] oneTimePrekeys;

    public KeyUploadRequest() {}

    public String getIdentityPublicKey() { return identityPublicKey; }
    public void setIdentityPublicKey(String identityPublicKey) { this.identityPublicKey = identityPublicKey; }
    public String getIdentitySigningPublicKey() { return identitySigningPublicKey; }
    public void setIdentitySigningPublicKey(String identitySigningPublicKey) { this.identitySigningPublicKey = identitySigningPublicKey; }
    public String getSignedPrekey() { return signedPrekey; }
    public void setSignedPrekey(String signedPrekey) { this.signedPrekey = signedPrekey; }
    public String getSignedPrekeySignature() { return signedPrekeySignature; }
    public void setSignedPrekeySignature(String signedPrekeySignature) { this.signedPrekeySignature = signedPrekeySignature; }
    public String[] getOneTimePrekeys() { return oneTimePrekeys; }
    public void setOneTimePrekeys(String[] oneTimePrekeys) { this.oneTimePrekeys = oneTimePrekeys; }
}
