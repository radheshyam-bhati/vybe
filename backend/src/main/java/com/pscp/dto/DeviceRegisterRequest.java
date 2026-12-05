package com.pscp.dto;

import jakarta.validation.constraints.NotBlank;

public class DeviceRegisterRequest {

    @NotBlank(message = "Device UUID is required")
    private String deviceUuid;

    private String deviceName;
    private String browserName;
    private String browserVersion;
    private String operatingSystem;

    public DeviceRegisterRequest() {}

    public String getDeviceUuid() { return deviceUuid; }
    public void setDeviceUuid(String deviceUuid) { this.deviceUuid = deviceUuid; }
    public String getDeviceName() { return deviceName; }
    public void setDeviceName(String deviceName) { this.deviceName = deviceName; }
    public String getBrowserName() { return browserName; }
    public void setBrowserName(String browserName) { this.browserName = browserName; }
    public String getBrowserVersion() { return browserVersion; }
    public void setBrowserVersion(String browserVersion) { this.browserVersion = browserVersion; }
    public String getOperatingSystem() { return operatingSystem; }
    public void setOperatingSystem(String operatingSystem) { this.operatingSystem = operatingSystem; }
}
