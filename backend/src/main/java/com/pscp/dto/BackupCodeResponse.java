package com.pscp.dto;

import java.util.List;

public class BackupCodeResponse {

    private List<String> codes;
    private long remaining;

    public BackupCodeResponse() {}

    public BackupCodeResponse(List<String> codes, long remaining) {
        this.codes = codes;
        this.remaining = remaining;
    }

    public List<String> getCodes() { return codes; }
    public void setCodes(List<String> codes) { this.codes = codes; }
    public long getRemaining() { return remaining; }
    public void setRemaining(long remaining) { this.remaining = remaining; }
}
