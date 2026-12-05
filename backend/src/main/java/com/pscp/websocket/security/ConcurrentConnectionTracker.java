package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

@Component
public class ConcurrentConnectionTracker {

    private final WebSocketSecurityProperties properties;
    private final WebSocketSecurityLogger securityLogger;

    private final Map<String, Set<String>> connectionsByUser;
    private final Map<String, Set<String>> connectionsByIp;
    private final Map<String, Set<String>> connectionsByDevice;
    private final Map<String, ConnectionInfo> allConnections;

    public ConcurrentConnectionTracker(WebSocketSecurityProperties properties,
                                       WebSocketSecurityLogger securityLogger) {
        this.properties = properties;
        this.securityLogger = securityLogger;
        this.connectionsByUser = new ConcurrentHashMap<>();
        this.connectionsByIp = new ConcurrentHashMap<>();
        this.connectionsByDevice = new ConcurrentHashMap<>();
        this.allConnections = new ConcurrentHashMap<>();
    }

    public boolean tryRegister(String sessionId, UUID userId, String ip, String deviceId, String path) {
        WebSocketSecurityProperties.Connection cfg = properties.getConnection();

        String userKey = userId != null ? userId.toString() : "anon";
        String deviceKey = deviceId != null ? deviceId : "unknown";

        int userCount = countByUser(userKey);
        if (userCount >= cfg.getMaxPerUser()) {
            securityLogger.logConnectionLimitExceeded("user", userKey, cfg.getMaxPerUser(), ip, userId);
            return false;
        }

        int ipCount = countByIp(ip);
        if (ipCount >= cfg.getMaxPerIp()) {
            securityLogger.logConnectionLimitExceeded("ip", ip, cfg.getMaxPerIp(), ip, userId);
            return false;
        }

        int deviceCount = countByDevice(deviceKey);
        if (deviceCount >= cfg.getMaxPerDevice()) {
            securityLogger.logConnectionLimitExceeded("device", deviceKey, cfg.getMaxPerDevice(), ip, userId);
            return false;
        }

        ConnectionInfo info = new ConnectionInfo(userKey, ip, deviceKey);
        allConnections.put(sessionId, info);
        connectionsByUser.computeIfAbsent(userKey, k -> new CopyOnWriteArraySet<>()).add(sessionId);
        connectionsByIp.computeIfAbsent(ip, k -> new CopyOnWriteArraySet<>()).add(sessionId);
        connectionsByDevice.computeIfAbsent(deviceKey, k -> new CopyOnWriteArraySet<>()).add(sessionId);

        return true;
    }

    public void unregister(String sessionId) {
        ConnectionInfo info = allConnections.remove(sessionId);
        if (info != null) {
            removeFromIndex(connectionsByUser, info.userKey, sessionId);
            removeFromIndex(connectionsByIp, info.ip, sessionId);
            removeFromIndex(connectionsByDevice, info.deviceKey, sessionId);
        }
    }

    public boolean isConnected(UUID userId) {
        return countByUser(userId.toString()) > 0;
    }

    public int getTotalConnections() {
        return allConnections.size();
    }

    public int getConnectionsByUser(UUID userId) {
        return countByUser(userId.toString());
    }

    public int getConnectionsByIp(String ip) {
        return countByIp(ip);
    }

    public int getConnectionsByDevice(String deviceId) {
        return countByDevice(deviceId);
    }

    private int countByUser(String userKey) {
        Set<String> sessions = connectionsByUser.get(userKey);
        return sessions != null ? sessions.size() : 0;
    }

    private int countByIp(String ip) {
        Set<String> sessions = connectionsByIp.get(ip);
        return sessions != null ? sessions.size() : 0;
    }

    private int countByDevice(String deviceKey) {
        Set<String> sessions = connectionsByDevice.get(deviceKey);
        return sessions != null ? sessions.size() : 0;
    }

    private void removeFromIndex(Map<String, Set<String>> index, String key, String sessionId) {
        Set<String> sessions = index.get(key);
        if (sessions != null) {
            sessions.remove(sessionId);
            if (sessions.isEmpty()) {
                index.remove(key);
            }
        }
    }

    private static class ConnectionInfo {
        final String userKey;
        final String ip;
        final String deviceKey;

        ConnectionInfo(String userKey, String ip, String deviceKey) {
            this.userKey = userKey;
            this.ip = ip;
            this.deviceKey = deviceKey;
        }
    }
}
