package com.pscp.websocket.security;

import com.pscp.config.WebSocketSecurityProperties;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class OriginValidator {

    private final WebSocketSecurityProperties properties;

    public OriginValidator(WebSocketSecurityProperties properties) {
        this.properties = properties;
    }

    public boolean validate(ServerHttpRequest request, String ip) {
        if (!validateUpgradeHeaders(request)) {
            return false;
        }

        List<String> allowedOrigins = properties.getOrigin().getAllowedOrigins();
        if (allowedOrigins == null || allowedOrigins.isEmpty() || allowedOrigins.contains("*")) {
            return true;
        }

        String origin = getHeader(request, "Origin");
        String host = getHeader(request, "Host");

        if (origin == null || origin.isBlank()) {
            return host != null && !host.isBlank();
        }

        String originHost = extractHost(origin);
        if (originHost == null) {
            return false;
        }

        for (String allowed : allowedOrigins) {
            String allowedHost = extractHost(allowed);
            if (originHost.equalsIgnoreCase(allowedHost)) {
                return true;
            }
        }

        if (host != null) {
            for (String allowed : allowedOrigins) {
                String allowedHost = extractHost(allowed);
                if (host.equalsIgnoreCase(allowedHost)) {
                    return true;
                }
            }
        }

        return false;
    }

    private boolean validateUpgradeHeaders(ServerHttpRequest request) {
        String upgrade = getHeader(request, "Upgrade");
        if (upgrade == null || !"websocket".equalsIgnoreCase(upgrade.trim())) {
            return false;
        }

        String connection = getHeader(request, "Connection");
        if (connection == null || !containsToken(connection, "Upgrade")) {
            return false;
        }

        String secVersion = getHeader(request, "Sec-WebSocket-Version");
        if (secVersion == null || secVersion.isBlank()) {
            return false;
        }

        String secKey = getHeader(request, "Sec-WebSocket-Key");
        if (secKey == null || secKey.isBlank()) {
            return false;
        }

        return true;
    }

    private String extractHost(String url) {
        if (url == null) return null;
        String lower = url.toLowerCase();
        int start = lower.startsWith("https://") ? 8 : lower.startsWith("http://") ? 7 : 0;
        int end = url.indexOf('/', start);
        if (end == -1) end = url.length();
        String hostPort = url.substring(start, end);
        int portIdx = hostPort.lastIndexOf(':');
        if (portIdx > 0) {
            return hostPort.substring(0, portIdx);
        }
        return hostPort;
    }

    private String getHeader(ServerHttpRequest request, String name) {
        List<String> values = request.getHeaders().get(name);
        if (values != null && !values.isEmpty()) {
            return values.get(0);
        }
        return null;
    }

    private boolean containsToken(String header, String token) {
        if (header == null) return false;
        String[] parts = header.split(",");
        for (String part : parts) {
            if (token.equalsIgnoreCase(part.trim())) {
                return true;
            }
        }
        return false;
    }
}
