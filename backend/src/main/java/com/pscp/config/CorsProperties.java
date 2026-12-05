package com.pscp.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.util.List;

@ConfigurationProperties(prefix = "vybe.cors")
public class CorsProperties {

    private final List<String> allowedOrigins;
    private final List<String> allowedMethods;
    private final List<String> allowedHeaders;
    private final List<String> exposedHeaders;
    private final boolean allowCredentials;
    private final long maxAgeSeconds;

    public CorsProperties(
            @DefaultValue({"http://localhost:8080"}) List<String> allowedOrigins,
            @DefaultValue({"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}) List<String> allowedMethods,
            @DefaultValue({"Accept", "Content-Type", "Authorization", "X-CSRF-TOKEN", "X-XSRF-TOKEN", "X-Requested-With", "Origin", "Cache-Control"}) List<String> allowedHeaders,
            @DefaultValue({"Content-Disposition", "X-CSRF-TOKEN", "X-XSRF-TOKEN", "X-Request-Id", "X-Trace-Id"}) List<String> exposedHeaders,
            @DefaultValue("true") boolean allowCredentials,
            @DefaultValue("1800") long maxAgeSeconds) {
        this.allowedOrigins = allowedOrigins;
        this.allowedMethods = allowedMethods;
        this.allowedHeaders = allowedHeaders;
        this.exposedHeaders = exposedHeaders;
        this.allowCredentials = allowCredentials;
        this.maxAgeSeconds = maxAgeSeconds;
    }

    public List<String> getAllowedOrigins() { return allowedOrigins; }
    public List<String> getAllowedMethods() { return allowedMethods; }
    public List<String> getAllowedHeaders() { return allowedHeaders; }
    public List<String> getExposedHeaders() { return exposedHeaders; }
    public boolean isAllowCredentials() { return allowCredentials; }
    public long getMaxAgeSeconds() { return maxAgeSeconds; }
}
