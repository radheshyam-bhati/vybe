package com.pscp.config;

import com.pscp.entity.Admin;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.SessionService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The bootstrap admin is driven entirely by the environment: on each startup
 * the configured identity/password are applied to the existing admin row, and
 * the previous credentials stop working once they change.
 */
@SpringBootTest
@ActiveProfiles("test")
class DatabaseInitializerTest {

    @Autowired
    private DatabaseInitializer initializer;

    @Autowired
    private AdminRepository adminRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AdminSessionService adminSessionService;

    @Autowired
    private SessionService sessionService;

    @Autowired
    private org.springframework.transaction.support.TransactionTemplate transactionTemplate;

    @BeforeEach
    @AfterEach
    void resetState() {
        adminRepository.findAll().forEach(admin -> {
            User user = admin.getUser();
            adminRepository.delete(admin);
            if (user != null) {
                userRepository.delete(user);
            }
        });
    }

    private void startWith(String email, String username, String password) {
        ReflectionTestUtils.setField(initializer, "adminEmail", email);
        ReflectionTestUtils.setField(initializer, "adminUsername", username);
        ReflectionTestUtils.setField(initializer, "adminPassword", password);
        initializer.run();
    }

    private Optional<User> findUser(String email) {
        return userRepository.findAll().stream()
                .filter(u -> email.trim().equalsIgnoreCase(u.getEmail()))
                .findFirst();
    }

    private boolean adminExistsFor(User user) {
        return adminRepository.findByUserId(user.getId())
                .map(Admin::isActive)
                .orElse(false);
    }

    @Test
    void seedsAdminFromEnvironment() {
        startWith("boss@example.com", "boss", "Sup3rSecret!");

        User user = findUser("boss@example.com").orElseThrow();
        assertEquals("boss", user.getUsername());
        assertTrue(adminExistsFor(user));
        assertTrue(passwordEncoder.matches("Sup3rSecret!", user.getPasswordHash()));
    }

    @Test
    void rotatingCredentialsMovesTheSameAdminAccountAndRetiresTheOldIdentity() {
        startWith("old@example.com", "oldadmin", "OldPassword1!");

        User oldUser = findUser("old@example.com").orElseThrow();
        java.util.UUID oldUserId = oldUser.getId();
        java.util.UUID oldAdminId = adminRepository.findByUserId(oldUserId).orElseThrow().getId();

        startWith("new@example.com", "newadmin", "NewPassword2!");

        User newUser = findUser("new@example.com").orElseThrow();
        assertEquals("newadmin", newUser.getUsername());
        assertTrue(adminExistsFor(newUser));
        assertTrue(passwordEncoder.matches("NewPassword2!", newUser.getPasswordHash()));

        // Same account, new identity — not a duplicate.
        assertEquals(oldUserId, newUser.getId());
        assertTrue(adminRepository.findByUserId(newUser.getId()).isPresent());
        assertEquals(oldAdminId, adminRepository.findByUserId(newUser.getId()).orElseThrow().getId());

        // The old identifiers no longer resolve to anything.
        assertTrue(findUser("old@example.com").isEmpty());
        assertTrue(userRepository.findByUsername("oldadmin").isEmpty());
    }

    @Test
    void changingPasswordRevokesExistingSessions() {
        startWith("root@example.com", "root", "FirstPassword1!");
        User user = findUser("root@example.com").orElseThrow();

        // Mint a session the way the login endpoint does (inside a transaction,
        // where the admin's lazy User reference can be initialized).
        String adminToken = transactionTemplate.execute(status -> {
            Admin admin = adminRepository.findByUserId(user.getId()).orElseThrow();
            return adminSessionService.createSession(admin, "127.0.0.1", "test-agent");
        });
        assertNotNull(adminSessionService.validateSession(adminToken),
                "sanity check: the freshly minted session validates");

        startWith("root@example.com", "root", "SecondPassword2!");

        assertNull(adminSessionService.validateSession(adminToken),
                "a session minted under the previous password must no longer authenticate");
    }

    @Test
    void adoptingTheSeededAdminRetyresTheDefaultLogin() {
        // Simulate a database seeded with the historical default identity.
        User seeded = new User();
        seeded.setEmail("admin@vybe.local");
        seeded.setUsername("admin");
        seeded.setDisplayName("Administrator");
        seeded.setPasswordHash(passwordEncoder.encode("SeededDefault1!"));
        seeded.setEmailVerified(true);
        seeded.setActive(true);
        seeded = userRepository.save(seeded);
        java.util.UUID seededId = seeded.getId();

        Admin seededAdmin = new Admin();
        seededAdmin.setUser(seeded);
        seededAdmin.setRole("ADMIN");
        seededAdmin.setActive(true);
        adminRepository.save(seededAdmin);

        startWith("ops@example.com", "ops", "EnvironmentPassword1!");

        User ops = findUser("ops@example.com").orElseThrow();
        assertEquals("ops", ops.getUsername());
        assertEquals(seededId, ops.getId(), "the existing admin row is reused");

        // The default identity can no longer be used to sign in.
        assertTrue(findUser("admin@vybe.local").isEmpty());
        assertTrue(userRepository.findByUsername("admin").isEmpty());
    }

    @Test
    void refusesToHijackAnIdenticalEmailBelongingToAnOrdinaryUser() {
        User someone = new User();
        someone.setEmail("taken@example.com");
        someone.setUsername("someone");
        someone.setDisplayName("Someone");
        someone.setPasswordHash(passwordEncoder.encode("SomeonePassword1!"));
        someone.setEmailVerified(true);
        someone.setActive(true);
        userRepository.save(someone);

        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> startWith("taken@example.com", "newadmin", "EnvironmentPassword1!"));

        assertTrue(error.getMessage().contains("VYBE_ADMIN_EMAIL"),
                "a conflicting non-admin account must be reported, not overwritten");
    }

    @Test
    void blankIdentityIsRejected() {
        assertThrows(IllegalStateException.class, () -> startWith("", "admin", "Password1!"));
        assertThrows(IllegalStateException.class, () -> startWith("admin@example.com", "", "Password1!"));
    }

    @Test
    void reRunningWithTheSameValuesIsIdempotent() {
        startWith("stable@example.com", "stable", "StablePassword1!");
        User first = findUser("stable@example.com").orElseThrow();
        String hash = first.getPasswordHash();

        startWith("stable@example.com", "stable", "StablePassword1!");

        User second = findUser("stable@example.com").orElseThrow();
        assertEquals(first.getId(), second.getId());
        assertEquals(hash, second.getPasswordHash(), "the password hash must not be rewritten");
        assertEquals(1, adminRepository.findAll().size());
    }
}
