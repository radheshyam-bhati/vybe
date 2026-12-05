package com.pscp.dto;

public class ApiResponse {

    private boolean success = true;
    private Object data;

    public ApiResponse() {}

    public ApiResponse(Object data) {
        this.data = data;
    }

    public boolean isSuccess() { return success; }
    public void setSuccess(boolean success) { this.success = success; }
    public Object getData() { return data; }
    public void setData(Object data) { this.data = data; }
}
