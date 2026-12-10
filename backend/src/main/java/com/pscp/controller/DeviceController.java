package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.dto.UserDto;
import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.repository.DeviceRepository;
import com.pscp.service.SessionService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Devices", description = "Register, list, rename, and remove user devices")
@RestController
@RequestMapping("/api/devices")
public class DeviceController {

    private final DeviceRepository deviceRepository;
    private final UserSessionExtractor sessionExtractor;
    private final SessionService sessionService;

    public DeviceController(DeviceRepository deviceRepository,
                            UserSessionExtractor sessionExtractor,
                            SessionService sessionService) {
        this.deviceRepository = deviceRepository;
        this.sessionExtractor = sessionExtractor;
        this.sessionService = sessionService;
    }

    @PostMapping("/register")
    public ResponseEntity<?> registerDevice(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();
        String deviceUuid = body.get("deviceUuid");
        if (deviceUuid == null || deviceUuid.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "deviceUuid is required."));
        }

        // Reuse an existing row for this deviceUuid (same browser installation) instead of
        // inserting a duplicate, which would violate the unique constraint on device_uuid.
        Device device = deviceRepository.findByDeviceUuid(deviceUuid).orElseGet(Device::new);
        device.setUser(user);
        device.setDeviceUuid(deviceUuid);
        device.setDeviceName(body.getOrDefault("deviceName", "Unknown"));
        device.setBrowserName(body.get("browserName"));
        device.setBrowserVersion(body.get("browserVersion"));
        device.setOperatingSystem(body.get("operatingSystem"));
        device.setTrusted(true);
        device.setLastSeen(Instant.now());
        device = deviceRepository.save(device);

        String ipAddress = request.getRemoteAddr();
        String userAgent = request.getHeader("User-Agent");
        String token = sessionService.createSession(user, device, ipAddress, userAgent);

        ResponseCookie cookie = ResponseCookie.from("__Host-user_session", token)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(30))
                .sameSite("Strict")
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "data", Map.of(
                        "user", UserDto.fromEntity(user),
                        "device", deviceDto(device)
                )));
    }

    @GetMapping
    public ResponseEntity<?> listDevices(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String currentDeviceUuid = request.getHeader("X-Device-Uuid");
        var devices = deviceRepository.findByUserId(userOpt.get().getId());
        var list = devices.stream().map(d -> {
            Map<String, Object> map = new java.util.LinkedHashMap<>();
            map.put("id", d.getId().toString());
            map.put("deviceUuid", d.getDeviceUuid());
            map.put("deviceName", d.getDeviceName() != null ? d.getDeviceName() : "Unknown");
            map.put("browserName", d.getBrowserName() != null ? d.getBrowserName() : "Unknown");
            map.put("operatingSystem", d.getOperatingSystem() != null ? d.getOperatingSystem() : "Unknown");
            map.put("trusted", d.isTrusted());
            map.put("isCurrent", currentDeviceUuid != null && currentDeviceUuid.equals(d.getDeviceUuid()));
            map.put("lastSeen", d.getLastSeen() != null ? d.getLastSeen().toString() : "");
            return map;
        }).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @PostMapping("/revoke-others")
    public ResponseEntity<?> revokeOtherDevices(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String currentDeviceUuid = request.getHeader("X-Device-Uuid");
        var devices = deviceRepository.findByUserId(userOpt.get().getId());
        int revoked = 0;
        for (Device d : devices) {
            if (currentDeviceUuid == null || !currentDeviceUuid.equals(d.getDeviceUuid())) {
                sessionService.revokeByDeviceId(d.getId());
                deviceRepository.deleteById(d.getId());
                revoked++;
            }
        }
        return ResponseEntity.ok(Map.of("success", true, "message", "Logged out from other devices.", "revokedCount", revoked));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> renameDevice(@PathVariable UUID id,
                                           @RequestBody Map<String, String> body,
                                           HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = deviceRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Device not found."));
        }

        Device device = opt.get();
        if (!device.getUser().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        String deviceName = body.get("deviceName");
        if (deviceName == null || deviceName.trim().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "deviceName is required."));
        }

        device.setDeviceName(deviceName.trim());
        deviceRepository.save(device);

        return ResponseEntity.ok(Map.of("success", true, "message", "Device renamed."));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> removeDevice(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = deviceRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Device not found."));
        }

        Device device = opt.get();
        if (!device.getUser().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        sessionService.revokeByDeviceId(id);
        deviceRepository.deleteById(id);

        return ResponseEntity.ok(Map.of("success", true, "message", "Device removed."));
    }

    private Map<String, Object> deviceDto(Device device) {
        Map<String, Object> dto = new java.util.LinkedHashMap<>();
        dto.put("id", device.getId().toString());
        dto.put("deviceUuid", device.getDeviceUuid());
        dto.put("deviceName", device.getDeviceName());
        dto.put("browserName", device.getBrowserName());
        dto.put("operatingSystem", device.getOperatingSystem());
        dto.put("trusted", device.isTrusted());
        dto.put("lastSeen", device.getLastSeen() != null ? device.getLastSeen().toString() : null);
        dto.put("createdAt", device.getCreatedAt() != null ? device.getCreatedAt().toString() : null);
        return dto;
    }
}