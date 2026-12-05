package com.pscp.validation;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PasswordValidatorTest {

    private PasswordValidator validator;

    @BeforeEach
    void setUp() {
        validator = new PasswordValidator();
    }

    private static final String VALID = "CorrectHorseBatteryStaple!1";

    @Test
    void validPassword() {
        assertTrue(validator.isValid(VALID, null));
    }

    @Test
    void rejectsNull() {
        assertFalse(validator.isValid(null, null));
    }

    @Test
    void rejectsBlank() {
        assertFalse(validator.isValid("", null));
        assertFalse(validator.isValid("   ", null));
    }

    @Test
    void rejectsTooShort() {
        assertFalse(validator.isValid("Abc1!def", null)); // 8 chars, need 12
    }

    @Test
    void rejectsTooLong() {
        String longPw = "Abc1!" + "x".repeat(124);
        assertFalse(validator.isValid(longPw, null));
    }

    @Test
    void rejectsNoUppercase() {
        assertFalse(validator.isValid("correcthorsebatterystaple!1", null));
    }

    @Test
    void rejectsNoLowercase() {
        assertFalse(validator.isValid("CORRECTHORSEBATTERYSTAPLE!1", null));
    }

    @Test
    void rejectsNoDigit() {
        assertFalse(validator.isValid("CorrectHorseBatteryStaple!", null));
    }

    @Test
    void rejectsNoSpecialChar() {
        assertFalse(validator.isValid("CorrectHorseBatteryStaple1", null));
    }

    @Test
    void rejectsExcessiveRepeatedChars() {
        assertFalse(validator.isValid("CorrectHorseBatteryStaple!1aaaa", null));
    }

    @Test
    void rejectsCommonPassword() {
        assertFalse(validator.isValid("Passw0rd!", null));
        assertFalse(validator.isValid("Password123!", null));
    }

    @Test
    void acceptsComplexPassword() {
        String pw = "MyN3w$ecureP@ssw0rd!";
        assertTrue(validator.isValid(pw, null));
    }
}
