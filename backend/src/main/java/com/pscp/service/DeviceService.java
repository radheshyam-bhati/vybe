package com.pscp.service;

import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class DeviceService {

    private static final Logger log = LoggerFactory.getLogger(DeviceService.class);

    private final DeviceRepository deviceRepository;
    private final UserRepository userRepository;
    private final SessionService sessionService;

    public DeviceService(DeviceRepository deviceRepository,
                         UserRepository userRepository,
                         SessionService sessionService) {
        this.deviceRepository = deviceRepository;
        this.userRepository = userRepository;
        this.sessionService = sessionService;
    }

    @Transactional
    public Device registerDevice(UUID userId, String deviceUuid, String deviceName,
                                  String browserName, String browserVersion,
                                  String operatingSystem, String ipAddress, String userAgent) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        var existing = deviceRepository.findByDeviceUuid(deviceUuid);
        if (existing.isPresent()) {
            Device device = existing.get();
            device.setUser(user);
            device.setBrowserName(browserName);
            device.setBrowserVersion(browserVersion);
            device.setOperatingSystem(operatingSystem);
            device.setDeviceName(deviceName);
            device.setLastSeen(Instant.now());
            device = deviceRepository.save(device);
            log.info("Device updated: {} (user: {})", deviceUuid, userId);
            return device;
        }

        Device device = new Device();
        device.setUser(user);
        device.setDeviceUuid(deviceUuid);
        device.setDeviceName(deviceName);
        device.setBrowserName(browserName);
        device.setBrowserVersion(browserVersion);
        device.setOperatingSystem(operatingSystem);
        device.setLastSeen(Instant.now());
        device = deviceRepository.save(device);
        log.info("Device registered: {} (user: {})", deviceUuid, userId);

        return device;
    }

    public List<Device> getUserDevices(UUID userId) {
        return deviceRepository.findByUserId(userId);
    }

    @Transactional
    public void removeDevice(UUID deviceId) {
        sessionService.revokeByDeviceId(deviceId);
        deviceRepository.deleteById(deviceId);
        log.info("Device removed: {}", deviceId);
    }

    @Transactional
    public void trustDevice(UUID deviceId) {
        Device device = deviceRepository.findById(deviceId)
                .orElseThrow(() -> new IllegalArgumentException("Device not found"));
        device.setTrusted(true);
        deviceRepository.save(device);
        log.info("Device trusted: {}", deviceId);
    }
}
