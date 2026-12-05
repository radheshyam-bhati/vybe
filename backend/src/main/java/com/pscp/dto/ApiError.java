package com.pscp.dto;

import java.util.List;

public class ApiError {

    private boolean success = false;
    private String message;
    private List<String> errors;

    public ApiError() {}

    public ApiError(String message, List<String> errors) {
        this.message = message;
        this.errors = errors;
    }

    public boolean isSuccess() { return success; }
    public void setSuccess(boolean success) { this.success = success; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public List<String> getErrors() { return errors; }
    public void setErrors(List<String> errors) { this.errors = errors; }
}
