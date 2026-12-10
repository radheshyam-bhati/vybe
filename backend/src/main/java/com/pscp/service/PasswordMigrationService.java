package com.pscp.service;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.regex.Pattern;

@Service
public class PasswordMigrationService {

    private static final Pattern BCRYPT_PATTERN = Pattern.compile("^\\$2[aby]\\$(\\d{2})\\$.+");
    private static final int MIN_BCRYPT_COST = 12;

    private final PasswordEncoder passwordEncoder;
    private final SecurityLogger securityLogger;

    public PasswordMigrationService(PasswordEncoder passwordEncoder,
                                    SecurityLogger securityLogger) {
        this.passwordEncoder = passwordEncoder;
        this.securityLogger = securityLogger;
    }

    public boolean needsMigration(String currentHash) {
        if (currentHash == null || currentHash.isBlank()) {
            return true;
        }

        var matcher = BCRYPT_PATTERN.matcher(currentHash);
        if (!matcher.matches()) {
            return true;
        }

        int cost = Integer.parseInt(matcher.group(1));
        return cost < MIN_BCRYPT_COST;
    }

    public String migrate(String rawPassword) {
        return passwordEncoder.encode(rawPassword);
    }

    public String rehashIfNeeded(String rawPassword, String currentHash,
                                  String userId, String email,
                                  String ipAddress, String userAgent, String endpoint) {
        if (needsMigration(currentHash)) {
            String newHash = migrate(rawPassword);
            securityLogger.log("PASSWORD_REHASHED", email, userId != null ? java.util.UUID.fromString(userId) : null,
                ipAddress, userAgent, endpoint);
            return newHash;
        }
        return null;
    }
}
