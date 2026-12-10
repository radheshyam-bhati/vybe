package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class SecurityLogger {

    public void log(String eventType, String email, UUID userId, String ipAddress, String userAgent, String endpoint) {
        String requestId = MDC.get("requestId");
        if (requestId == null) requestId = UUID.randomUUID().toString().substring(0, 8);

        Logger log = LoggerFactory.getLogger("vybe.security." + eventType);

        MDC.put("requestId", requestId);
        MDC.put("eventType", eventType);
        MDC.put("ip", ipAddress != null ? ipAddress : "unknown");
        MDC.put("ua", userAgent != null ? userAgent : "unknown");
        MDC.put("endpoint", endpoint != null ? endpoint : "unknown");
        if (email != null) MDC.put("email", email);
        if (userId != null) MDC.put("userId", userId.toString());

        switch (eventType) {
            case "LOGIN_SUCCESS" -> log.info("Authentication succeeded");
            case "LOGIN_FAILED" -> log.warn("Authentication failed");
            case "ACCOUNT_LOCKED" -> log.warn("Account locked due to failed attempts");
            case "ACCOUNT_UNLOCKED" -> log.info("Account unlocked");
            case "RATE_LIMIT_EXCEEDED" -> log.warn("Rate limit exceeded");
            case "PASSWORD_RESET_REQUEST" -> log.info("Password reset requested");
            case "PASSWORD_RESET_COMPLETED" -> log.info("Password reset completed");
            case "EMAIL_VERIFIED" -> log.info("Email verified");
            case "SIGNUP_COMPLETED" -> log.info("Account created");
            case "PASSWORD_CHANGED" -> log.info("Password changed");
            case "PASSWORD_REHASHED" -> log.info("Password hash upgraded");
            default -> log.info("Security event: {}", eventType);
        }

        MDC.clear();
    }
}
