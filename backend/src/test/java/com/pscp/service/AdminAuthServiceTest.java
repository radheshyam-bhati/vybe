package com.pscp.service;

import com.pscp.entity.Admin;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import org.mockito.Mockito;

@ExtendWith(MockitoExtension.class)
class AdminAuthServiceTest {

    @Mock
    private AdminRepository adminRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private AdminSessionService sessionService;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private AuthSecurityService authSecurityService;
    @Mock
    private SecurityLogger securityLogger;
    @Mock
    private PasswordMigrationService passwordMigrationService;

    private User user;
    private Admin admin;
    private AdminAuthService service;

    @BeforeEach
    void setUp() {
        service = new AdminAuthService(adminRepository, userRepository, sessionService, passwordEncoder,
                authSecurityService, securityLogger, passwordMigrationService);
        user = new User();
        user.setId(UUID.randomUUID());
        user.setUsername("admin");
        user.setEmail("admin@test.com");
        user.setPasswordHash("$2a$10$encodedhash");

        admin = new Admin();
        admin.setId(UUID.randomUUID());
        admin.setUser(user);
        admin.setRole("ADMIN");
        admin.setActive(true);

        Mockito.lenient().when(authSecurityService.isIpRateLimited(anyString(), anyString())).thenReturn(false);
        Mockito.lenient().when(authSecurityService.checkAccountLock(anyString()))
                .thenReturn(new AuthSecurityService.LockCheckResult(false, 0));
        Mockito.lenient().when(authSecurityService.requiresBackoff(anyString())).thenReturn(false);
        Mockito.lenient().when(passwordMigrationService.rehashIfNeeded(anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString())).thenReturn(null);
    }

    @Test
    void login_withValidCredentials_returnsToken() {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.of(admin));
        when(passwordEncoder.matches("correct-password", user.getPasswordHash())).thenReturn(true);
        when(sessionService.createSession(any(Admin.class), anyString(), anyString())).thenReturn("session-token");

        Optional<String> result = service.login("admin", "correct-password", "127.0.0.1", "test-agent");

        assertTrue(result.isPresent());
        assertEquals("session-token", result.get());
        verify(userRepository).save(user);
    }

    @Test
    void login_withWrongPassword_returnsEmpty() {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.of(admin));
        when(passwordEncoder.matches("wrong-password", user.getPasswordHash())).thenReturn(false);

        Optional<String> result = service.login("admin", "wrong-password", "127.0.0.1", "test-agent");

        assertTrue(result.isEmpty());
        verify(authSecurityService).recordFailedAttempt(anyString(), anyString(), anyString(), anyString(), anyString());
        verify(userRepository, never()).save(any());
    }

    @Test
    void login_withNonExistentUser_returnsEmpty() {
        when(userRepository.findByUsername("nonexistent")).thenReturn(Optional.empty());

        Optional<String> result = service.login("nonexistent", "password", "127.0.0.1", "test-agent");

        assertTrue(result.isEmpty());
        verify(authSecurityService, never()).recordFailedAttempt(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void login_withNonAdminUser_returnsEmpty() {
        when(userRepository.findByUsername("regular")).thenReturn(Optional.of(user));
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.empty());

        Optional<String> result = service.login("regular", "password", "127.0.0.1", "test-agent");

        assertTrue(result.isEmpty());
        verify(authSecurityService).recordFailedAttempt(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void login_withLockedAccount_returnsEmpty() {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        when(authSecurityService.checkAccountLock(user.getId().toString()))
                .thenReturn(new AuthSecurityService.LockCheckResult(true, 900));

        Optional<String> result = service.login("admin", "password", "127.0.0.1", "test-agent");

        assertTrue(result.isEmpty());
        verify(passwordEncoder, never()).matches(anyString(), anyString());
    }

    @Test
    void login_withRateLimitedIp_returnsEmpty() {
        when(authSecurityService.isIpRateLimited("10.0.0.1", "/api/admin/login")).thenReturn(true);

        Optional<String> result = service.login("admin", "password", "10.0.0.1", "test-agent");

        assertTrue(result.isEmpty());
        verify(userRepository, never()).findByUsername(anyString());
    }

    @Test
    void logout_revokesSession() {
        service.logout("session-token");
        verify(sessionService).revokeSession("session-token");
    }

    @Test
    void isAdmin_withActiveAdmin_returnsTrue() {
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.of(admin));
        assertTrue(service.isAdmin(user.getId()));
    }

    @Test
    void isAdmin_withInactiveAdmin_returnsFalse() {
        admin.setActive(false);
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.of(admin));
        assertFalse(service.isAdmin(user.getId()));
    }

    @Test
    void isAdmin_withNoAdminRecord_returnsFalse() {
        when(adminRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        assertFalse(service.isAdmin(user.getId()));
    }
}
