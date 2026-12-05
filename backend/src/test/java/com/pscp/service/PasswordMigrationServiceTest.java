package com.pscp.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PasswordMigrationServiceTest {

    private PasswordMigrationService service;
    private PasswordEncoder passwordEncoder;

    @Mock
    private SecurityLogger securityLogger;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder(12);
        service = new PasswordMigrationService(passwordEncoder, securityLogger);
    }

    @Test
    void needsMigration_withNullHash_returnsTrue() {
        assertTrue(service.needsMigration(null));
    }

    @Test
    void needsMigration_withBlankHash_returnsTrue() {
        assertTrue(service.needsMigration(""));
        assertTrue(service.needsMigration("   "));
    }

    @Test
    void needsMigration_withPlainText_returnsTrue() {
        assertTrue(service.needsMigration("password123"));
    }

    @Test
    void needsMigration_withMd5Hash_returnsTrue() {
        assertTrue(service.needsMigration("5f4dcc3b5aa765d61d8327deb882cf99"));
    }

    @Test
    void needsMigration_withSha1Hash_returnsTrue() {
        assertTrue(service.needsMigration("5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8"));
    }

    @Test
    void needsMigration_withWeakBcryptCost10_returnsTrue() {
        BCryptPasswordEncoder weakEncoder = new BCryptPasswordEncoder(10);
        String hash = weakEncoder.encode("Test@1234Password");
        assertTrue(service.needsMigration(hash));
    }

    @Test
    void needsMigration_withWeakBcryptCost8_returnsTrue() {
        BCryptPasswordEncoder weakEncoder = new BCryptPasswordEncoder(8);
        String hash = weakEncoder.encode("Test@1234Password");
        assertTrue(service.needsMigration(hash));
    }

    @Test
    void needsMigration_withStrongBcryptCost12_returnsFalse() {
        String hash = passwordEncoder.encode("Test@1234Password");
        assertFalse(service.needsMigration(hash));
    }

    @Test
    void needsMigration_withStrongBcryptCost13_returnsFalse() {
        BCryptPasswordEncoder strongEncoder = new BCryptPasswordEncoder(13);
        String hash = strongEncoder.encode("Test@1234Password");
        assertFalse(service.needsMigration(hash));
    }

    @Test
    void needsMigration_withStrongBcryptCost14_returnsFalse() {
        BCryptPasswordEncoder strongEncoder = new BCryptPasswordEncoder(14);
        String hash = strongEncoder.encode("Test@1234Password");
        assertFalse(service.needsMigration(hash));
    }

    @Test
    void migrate_returnsValidBcryptHash() {
        String rawPassword = "MySecure@Password123";
        String hash = service.migrate(rawPassword);

        assertNotNull(hash);
        assertTrue(hash.startsWith("$2a$12$") || hash.startsWith("$2b$12$") || hash.startsWith("$2y$12$"));
        assertTrue(passwordEncoder.matches(rawPassword, hash));
    }

    @Test
    void rehashIfNeeded_withWeakHash_upgradesHash() {
        BCryptPasswordEncoder weakEncoder = new BCryptPasswordEncoder(8);
        String weakHash = weakEncoder.encode("Test@1234Password");

        String newHash = service.rehashIfNeeded("Test@1234Password", weakHash,
            "00000000-0000-0000-0000-000000000001", "test@test.com", "127.0.0.1", "test-agent", "/api/auth/login");

        assertNotNull(newHash);
        assertTrue(newHash.startsWith("$2a$12$") || newHash.startsWith("$2b$12$") || newHash.startsWith("$2y$12$"));
        verify(securityLogger).log(eq("PASSWORD_REHASHED"), anyString(), any(), anyString(), anyString(), anyString());
    }

    @Test
    void rehashIfNeeded_withStrongHash_returnsNull() {
        String strongHash = passwordEncoder.encode("Test@1234Password");

        String result = service.rehashIfNeeded("Test@1234Password", strongHash,
            "00000000-0000-0000-0000-000000000001", "test@test.com", "127.0.0.1", "test-agent", "/api/auth/login");

        assertNull(result);
        verify(securityLogger, never()).log(anyString(), anyString(), any(), anyString(), anyString(), anyString());
    }

    @Test
    void rehashIfNeeded_withPlainText_upgradesHash() {
        String result = service.rehashIfNeeded("Test@1234Password", "plaintext-hash",
            "00000000-0000-0000-0000-000000000001", "test@test.com", "127.0.0.1", "test-agent", "/api/auth/login");

        assertNotNull(result);
        assertTrue(result.startsWith("$2a$12$") || result.startsWith("$2b$12$") || result.startsWith("$2y$12$"));
        verify(securityLogger).log(eq("PASSWORD_REHASHED"), anyString(), any(), anyString(), anyString(), anyString());
    }

    @Test
    void migratedHash_verifiesSuccessfully() {
        String rawPassword = "MySecure@Password123";
        String hash = service.migrate(rawPassword);

        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
        assertTrue(encoder.matches(rawPassword, hash));
    }

    @Test
    void migratedHash_rejectsWrongPassword() {
        String hash = service.migrate("MySecure@Password123");

        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
        assertFalse(encoder.matches("Wrong@Password456", hash));
    }
}
