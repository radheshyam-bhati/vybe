package com.pscp.config;

import com.pscp.entity.Admin;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.BackupCodeRepository;
import com.pscp.repository.MfaTrustedDeviceRepository;
import com.pscp.repository.UserRepository;
import com.pscp.repository.WebAuthnCredentialRepository;
import com.pscp.service.AdminSessionService;
import com.pscp.service.SessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Seeds and continuously synchronizes the bootstrap admin account with the
 * environment.
 *
 * <p>Identity ({@code VYBE_ADMIN_EMAIL}, {@code VYBE_ADMIN_USERNAME}) and the
 * password ({@code VYBE_ADMIN_PASSWORD}) are owned by the environment: on every
 * startup whatever is configured is applied to the existing admin account. When
 * the email, username or password changes, every session tied to the old
 * credentials is revoked and the previous identity stops working immediately.
 *
 * <p>Two situations need extra care:
 * <ul>
 *   <li><b>Identity moved out from under a stale row.</b> If the configured
 *       email/username now belongs to an ordinary user (or to a second admin
 *       row), the old admin row is deleted and its keys are released, so the
 *       previous credentials can no longer be exchanged for a session. A row
 *       that still exists holding the <em>old</em> identity is retired for the
 *       same reason.</li>
 *   <li><b>Password changed.</b> Secondary authenticators that exist only
 *       because the old password was accepted are reset: backup codes are
 *       dropped, TOTP enrollment is cleared, WebAuthn/passkey credentials and
 *       MFA trusted devices are deleted.</li>
 * </ul>
 */
@Component
public class DatabaseInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DatabaseInitializer.class);

    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AdminSessionService adminSessionService;
    private final SessionService sessionService;
    private final BackupCodeRepository backupCodeRepository;
    private final MfaTrustedDeviceRepository mfaTrustedDeviceRepository;
    private final WebAuthnCredentialRepository webAuthnCredentialRepository;

    @Value("${vybe.admin.password:}")
    private String adminPassword;

    @Value("${vybe.admin.email:admin@vybe.local}")
    private String adminEmail;

    @Value("${vybe.admin.username:admin}")
    private String adminUsername;

    public DatabaseInitializer(AdminRepository adminRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AdminSessionService adminSessionService,
            SessionService sessionService,
            BackupCodeRepository backupCodeRepository,
            MfaTrustedDeviceRepository mfaTrustedDeviceRepository,
            WebAuthnCredentialRepository webAuthnCredentialRepository) {
        this.adminRepository = adminRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminSessionService = adminSessionService;
        this.sessionService = sessionService;
        this.backupCodeRepository = backupCodeRepository;
        this.mfaTrustedDeviceRepository = mfaTrustedDeviceRepository;
        this.webAuthnCredentialRepository = webAuthnCredentialRepository;
    }

    @Override
    @Transactional
    public void run(String... args) {
        String configuredEmail = normalize(adminEmail);
        String configuredUsername = normalize(adminUsername);
        if (configuredEmail.isBlank() || configuredUsername.isBlank()) {
            throw new IllegalStateException("VYBE_ADMIN_EMAIL and VYBE_ADMIN_USERNAME must not be blank");
        }
        if (!configuredEmail.contains("@")) {
            throw new IllegalStateException("VYBE_ADMIN_EMAIL must be a valid email address");
        }

        Admin admin = resolveAdmin(configuredEmail, configuredUsername);
        User user = admin != null ? admin.getUser() : null;

        // Previous identity, used below to detect that a rotation happened.
        String previousEmail = user != null ? normalize(user.getEmail()) : null;
        String previousUsername = user != null ? normalize(user.getUsername()) : null;

        boolean created = user == null;
        boolean passwordChanged = false;

        if (user == null) {
            user = new User();
        }

        user.setEmail(configuredEmail);
        user.setUsername(configuredUsername);
        user.setDisplayName("Administrator");
        user.setEmailVerified(true);
        user.setActive(true);
        user.setSearchable(false);
        user.setMfaEnabled(false);
        user.setMfaSecret(null);

        if (adminPassword != null && !adminPassword.isBlank()) {
            if (created || !passwordEncoder.matches(adminPassword, user.getPasswordHash())) {
                user.setPasswordHash(passwordEncoder.encode(adminPassword));
                passwordChanged = true;
            }
        } else if (created) {
            // No configured password: keep the account usable but log it loudly.
            String generatedPassword = generatePassword();
            user.setPasswordHash(passwordEncoder.encode(generatedPassword));
            log.warn("No VYBE_ADMIN_PASSWORD configured. A random admin password was generated for '{}': {}",
                    configuredUsername, generatedPassword);
            log.warn("Set VYBE_ADMIN_PASSWORD before deployment — the generated password is only shown here.");
        } else if (passwordChanged) {
            log.warn("VYBE_ADMIN_PASSWORD is blank; the existing admin password was left unchanged.");
        }

        user = userRepository.save(user);

        if (admin == null) {
            admin = new Admin();
            admin.setUser(user);
        }
        admin.setRole("ADMIN");
        admin.setActive(true);
        adminRepository.save(admin);

        // Everything tied to the previous credentials is now stale.
        boolean emailChanged = !configuredEmail.equals(previousEmail);
        boolean usernameChanged = !configuredUsername.equals(previousUsername);
        if (created || emailChanged || usernameChanged || passwordChanged) {
            revokeAccess(admin, user, passwordChanged,
                    created ? "admin account created" : "admin credentials changed");
        }

        if (created) {
            log.info("Admin account created for username '{}' and email '{}'", configuredUsername, configuredEmail);
        } else if (emailChanged || usernameChanged || passwordChanged) {
            log.info("Admin credentials synchronized: username '{}' -> '{}', email '{}' -> '{}' (password {}changed)",
                    previousUsername, configuredUsername,
                    previousEmail, configuredEmail,
                    passwordChanged ? "" : "not ");
        } else {
            log.info("Admin credentials already up to date for username '{}' and email '{}'",
                    configuredUsername, configuredEmail);
        }
    }

    /**
     * Find the environment-owned admin row, if any, and make its identity
     * available to the configured values.
     *
     * <p>Returns {@code null} when a fresh account must be created. Any admin
     * row that is superseded here is deleted so that its credentials — which are
     * no longer the configured ones — cannot be used to log in.
     */
    private Admin resolveAdmin(String email, String username) {
        User byEmail = userRepository.findByEmail(email).orElse(null);
        User byUsername = userRepository.findByUsername(username).orElse(null);

        Admin emailAdmin = byEmail != null ? adminRepository.findByUserId(byEmail.getId()).orElse(null) : null;
        Admin usernameAdmin = byUsername != null
                ? adminRepository.findByUserId(byUsername.getId()).orElse(null)
                : null;

        Admin target = null;

        // 1. Either configured identifier already resolves to an admin.
        if (emailAdmin != null && usernameAdmin != null) {
            if (!emailAdmin.getId().equals(usernameAdmin.getId())) {
                // Two different admin accounts own the two identifiers. Keep the
                // one the email points at (the primary login identifier) and
                // retire the other.
                log.warn("VYBE_ADMIN_EMAIL and VYBE_ADMIN_USERNAME point at different admin accounts; "
                        + "retiring the account referenced by the username");
                retire(emailAdmin, usernameAdmin);
            }
            target = emailAdmin;
        } else if (emailAdmin != null) {
            target = emailAdmin;
        } else if (usernameAdmin != null) {
            target = usernameAdmin;
        }

        // 2. Neither identifier belongs to an admin: adopt the seeded admin row
        //    if the identifiers are free. This is the database seeded with
        //    admin@vybe.local / admin and then driven by environment values.
        if (target == null && byEmail == null && byUsername == null) {
            target = pickSeededAdmin();
        }

        // 3. An ordinary user already owns one of the configured identifiers and
        //    no admin row can be adopted: fail loudly rather than hijack them.
        if (target == null && (byEmail != null || byUsername != null)) {
            if (byEmail != null) {
                throw new IllegalStateException(
                        "VYBE_ADMIN_EMAIL is already used by another, non-admin account: " + email);
            }
            throw new IllegalStateException(
                    "VYBE_ADMIN_USERNAME is already used by another, non-admin account: " + username);
        }

        // 4. Retire any admin row whose identity we are moving away from, or any
        //    surplus admin row, so the abandoned credentials stop working.
        retireOtherAdmins(target);

        return target;
    }

    /**
     * The row created by an earlier seeding run. Prefer the default identity,
     * then any single admin account that has never had another owner.
     */
    private Admin pickSeededAdmin() {
        List<Admin> admins = adminRepository.findAll();
        Optional<Admin> seeded = admins.stream()
                .filter(a -> a.getUser() != null
                        && "admin@vybe.local".equalsIgnoreCase(a.getUser().getEmail())
                        && "admin".equalsIgnoreCase(a.getUser().getUsername()))
                .findFirst();
        if (seeded.isPresent()) {
            return seeded.get();
        }
        return admins.size() == 1 ? admins.get(0) : null;
    }

    private void retireOtherAdmins(Admin target) {
        for (Admin admin : adminRepository.findAll()) {
            if (target == null || !admin.getId().equals(target.getId())) {
                retire(target, admin);
            }
        }
    }

    /** Keep {@code keep}, delete the superseded admin row and its linked user. */
    private void retire(Admin keep, Admin stale) {
        if (stale == null || (keep != null && keep.getId().equals(stale.getId()))) {
            return;
        }
        User staleUser = stale.getUser();
        String staleEmail = staleUser != null ? staleUser.getEmail() : "<unknown>";

        // Sessions and audit rows cascade with the admin row; the linked user
        // row goes too, releasing the old email/username for reuse.
        adminSessionService.revokeAllSessions(stale.getId());
        adminRepository.delete(stale);

        if (staleUser != null) {
            purgeUserAuthentication(staleUser.getId());
            userRepository.delete(staleUser);
        }
        log.warn("Retired previous admin account '{}'; its credentials can no longer be used", staleEmail);
    }

    /** Invalidate every session and secondary authenticator for a user. */
    private void revokeAccess(Admin admin, User user, boolean resetAuthenticators, String reason) {
        adminSessionService.revokeAllSessions(admin.getId());
        sessionService.revokeAllUserSessions(user.getId());

        if (resetAuthenticators) {
            int credentials = 0;
            try {
                credentials = webAuthnCredentialRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).size();
            } catch (RuntimeException e) {
                log.debug("Could not count passkeys for {}: {}", user.getId(), e.getMessage());
            }
            purgeUserAuthentication(user.getId());
            if (credentials > 0) {
                log.info("Removed {} passkey(s) for the admin account", credentials);
            }
        }

        log.info("Revoked all admin and user sessions for '{}' ({})", user.getUsername(), reason);
    }

    private void purgeUserAuthentication(UUID userId) {
        backupCodeRepository.deleteByUserId(userId);
        mfaTrustedDeviceRepository.deleteByUserId(userId);
        webAuthnCredentialRepository.deleteByUserId(userId);
        sessionService.revokeAllUserSessions(userId);
    }

    private String generatePassword() {
        byte[] bytes = new byte[18];
        new SecureRandom().nextBytes(bytes);
        return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase();
    }
}
