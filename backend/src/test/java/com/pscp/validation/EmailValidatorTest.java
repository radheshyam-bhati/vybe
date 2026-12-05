package com.pscp.validation;

import jakarta.validation.ConstraintValidatorContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class EmailValidatorTest {

    private EmailValidator validator;
    private ConstraintValidatorContext ctx;

    @BeforeEach
    void setUp() {
        validator = new EmailValidator();
    }

    @Test
    void validEmails() {
        assertTrue(validator.isValid("user@example.com", ctx));
        assertTrue(validator.isValid("user.name@example.co.uk", ctx));
        assertTrue(validator.isValid("user+tag@example.org", ctx));
        assertTrue(validator.isValid("a@b.cd", ctx));
    }

    @Test
    void rejectsNull() {
        assertFalse(validator.isValid(null, ctx));
    }

    @Test
    void rejectsBlank() {
        assertFalse(validator.isValid("", ctx));
        assertFalse(validator.isValid("   ", ctx));
    }

    @Test
    void rejectsMissingAt() {
        assertFalse(validator.isValid("userexample.com", ctx));
    }

    @Test
    void rejectsMultipleAt() {
        assertFalse(validator.isValid("user@domain@com", ctx));
    }

    @Test
    void rejectsLeadingDot() {
        assertFalse(validator.isValid(".user@example.com", ctx));
    }

    @Test
    void rejectsTrailingDot() {
        assertFalse(validator.isValid("user.@example.com", ctx));
    }

    @Test
    void rejectsConsecutiveDots() {
        assertFalse(validator.isValid("user..name@example.com", ctx));
    }

    @Test
    void rejectsTooLongLocal() {
        String longLocal = "a".repeat(65) + "@example.com";
        assertFalse(validator.isValid(longLocal, ctx));
    }

    @Test
    void rejectsTooLongTotal() {
        String local = "a".repeat(64);
        String domain = "b".repeat(260);
        assertFalse(validator.isValid(local + "@" + domain, ctx));
    }

    @Test
    void rejectsUnicodeTricks() {
        assertFalse(validator.isValid("user@exаmple.com", ctx)); // Cyrillic 'а'
    }

    @Test
    void rejectsDomainStartingWithDot() {
        assertFalse(validator.isValid("user@.example.com", ctx));
    }

    @Test
    void rejectsEmptyLocal() {
        assertFalse(validator.isValid("@example.com", ctx));
    }

    @Test
    void rejectsEmptyDomain() {
        assertFalse(validator.isValid("user@", ctx));
    }
}
