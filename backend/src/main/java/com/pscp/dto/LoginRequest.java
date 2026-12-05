package com.pscp.dto;

import com.pscp.validation.InputSanitizer;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class LoginRequest {

    @NotBlank
    @Size(min = 1, max = 255)
    private String login;

    @NotBlank
    @Size(min = 1, max = 128)
    private String password;

    private String deviceUuid;
    private String devicePublicKey;
    private boolean rememberDevice;
    private BrowserInfo browserInfo;

    public LoginRequest() {}

    public String getLogin() { return login; }

    public void setLogin(String login) {
        this.login = login != null ? InputSanitizer.sanitize(login).trim() : null;
    }

    public String getPassword() { return password; }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getDeviceUuid() { return deviceUuid; }
    public void setDeviceUuid(String deviceUuid) { this.deviceUuid = deviceUuid; }
    public String getDevicePublicKey() { return devicePublicKey; }
    public void setDevicePublicKey(String devicePublicKey) { this.devicePublicKey = devicePublicKey; }
    public boolean isRememberDevice() { return rememberDevice; }
    public void setRememberDevice(boolean rememberDevice) { this.rememberDevice = rememberDevice; }
    public BrowserInfo getBrowserInfo() { return browserInfo; }
    public void setBrowserInfo(BrowserInfo browserInfo) { this.browserInfo = browserInfo; }

    public static class BrowserInfo {
        private String browserName;
        private String browserVersion;
        private String os;

        public String getBrowserName() { return browserName; }
        public void setBrowserName(String browserName) { this.browserName = browserName; }
        public String getBrowserVersion() { return browserVersion; }
        public void setBrowserVersion(String browserVersion) { this.browserVersion = browserVersion; }
        public String getOs() { return os; }
        public void setOs(String os) { this.os = os; }
    }
}
