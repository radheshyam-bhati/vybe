package com.pscp.validation;

import com.pscp.dto.SignupRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class SignupRequestValidationTest {

    @Autowired
    private Validator validator;

    @Test
    void validSignupRequestPasses() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("john_doe");
        req.setPassword("C0rrectHorse!battery");
        req.setDisplayName("John Doe");

        Set<ConstraintViolation<SignupRequest>> violations = validator.validate(req);
        assertTrue(violations.isEmpty(), "Expected no violations but got: " + violations);
    }

    @Test
    void blankEmailFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("");
        req.setUsername("john_doe");
        req.setPassword("C0rrectHorse!battery");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void invalidEmailFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("not-an-email");
        req.setUsername("john_doe");
        req.setPassword("C0rrectHorse!battery");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void blankUsernameFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("");
        req.setPassword("C0rrectHorse!battery");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void usernameWithHtmlFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("<script>");
        req.setPassword("C0rrectHorse!battery");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void weakPasswordFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("john_doe");
        req.setPassword("password");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void commonPasswordFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("john_doe");
        req.setPassword("Password123!");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void passwordContainsUsernameFails() {
        SignupRequest req = new SignupRequest();
        req.setEmail("test@example.com");
        req.setUsername("john");
        req.setPassword("johnIsMyP@ssword1");

        assertFalse(validator.validate(req).isEmpty());
    }

    @Test
    void sanitizesEmailOnSet() {
        SignupRequest req = new SignupRequest();
        req.setEmail("  TEST@Example.com  ");
        assertEquals("test@example.com", req.getEmail());
    }

    @Test
    void sanitizesUsernameOnSet() {
        SignupRequest req = new SignupRequest();
        req.setUsername("  User.Name!  ");
        assertEquals("user.name", req.getUsername());
    }

    @Test
    void sanitizesDisplayNameOnSet() {
        SignupRequest req = new SignupRequest();
        req.setDisplayName("  <b>John</b> Doe  ");
        assertEquals("John Doe", req.getDisplayName());
    }
}
