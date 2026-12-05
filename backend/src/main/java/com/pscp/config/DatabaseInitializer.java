package com.pscp.config;

import com.pscp.entity.Admin;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class DatabaseInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DatabaseInitializer.class);

    private static final String ADMIN_EMAIL = "admin@vybe.local";
    private static final String ADMIN_USERNAME = "admin";

    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${vybe.admin.password:}")
    private String adminPassword;

    public DatabaseInitializer(AdminRepository adminRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder) {
        this.adminRepository = adminRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        if (adminRepository.findByUserEmail(ADMIN_EMAIL).isPresent()) {
            log.info("Admin user '{}' already exists.", ADMIN_EMAIL);
            return;
        }

        String password = adminPassword;
        if (password == null || password.isBlank()) {
            password = java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 20) + "!Aa1";
            log.warn("No admin password configured via 'vybe.admin.password'. " +
                    "A random password has been generated. " +
                    "Set VYBE_ADMIN_PASSWORD environment variable to control this.");
            log.warn("CHANGE THIS PASSWORD IMMEDIATELY after first login — check application logs for the generated value.");
        } else {
            log.info("No admin found. Creating default admin user '{}'...", ADMIN_EMAIL);
        }

        User user = new User();
        user.setEmail(ADMIN_EMAIL);
        user.setUsername(ADMIN_USERNAME);
        user.setDisplayName("Administrator");
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setEmailVerified(true);
        user.setActive(true);
        user.setSearchable(false);
        user = userRepository.save(user);

        Admin admin = new Admin();
        admin.setUser(user);
        admin.setRole("ADMIN");
        admin.setActive(true);
        adminRepository.save(admin);

        log.info("Default admin user created successfully (userId={}, adminId={})", user.getId(), admin.getId());
    }
}
