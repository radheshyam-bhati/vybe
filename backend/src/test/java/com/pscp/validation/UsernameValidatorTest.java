package com.pscp.validation;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class UsernameValidatorTest {

    private UsernameValidator validator;

    @BeforeEach
    void setUp() {
        validator = new UsernameValidator();
    }

    @Test
    void validUsernames() {
        assertTrue(validator.isValid("john_doe", null));
        assertTrue(validator.isValid("user.name", null));
        assertTrue(validator.isValid("abc", null));
        assertTrue(validator.isValid("a_b.c", null));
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
        assertFalse(validator.isValid("ab", null));
    }

    @Test
    void rejectsTooLong() {
        assertFalse(validator.isValid("a".repeat(31), null));
    }

    @Test
    void rejectsHtmlTags() {
        assertFalse(validator.isValid("<script>", null));
        assertFalse(validator.isValid("user<b>name</b>", null));
    }

    @Test
    void rejectsSqlKeywords() {
        assertFalse(validator.isValid("select", null));
        assertFalse(validator.isValid("drop_table", null));
    }

    @Test
    void rejectsEmojis() {
        assertFalse(validator.isValid("user😀name", null));
    }

    @Test
    void rejectsControlChars() {
        assertFalse(validator.isValid("user\u0000name", null));
    }

    @Test
    void rejectsLeadingDot() {
        assertFalse(validator.isValid(".username", null));
    }

    @Test
    void rejectsTrailingDot() {
        assertFalse(validator.isValid("username.", null));
    }

    @Test
    void rejectsLeadingUnderscore() {
        assertFalse(validator.isValid("_username", null));
    }

    @Test
    void rejectsTrailingUnderscore() {
        assertFalse(validator.isValid("username_", null));
    }

    @Test
    void rejectsConsecutiveDots() {
        assertFalse(validator.isValid("user..name", null));
    }

    @Test
    void rejectsConsecutiveUnderscores() {
        assertFalse(validator.isValid("user__name", null));
    }

    @Test
    void rejectsSpaces() {
        assertFalse(validator.isValid("user name", null));
    }

    @Test
    void rejectsSpecialChars() {
        assertFalse(validator.isValid("user@name", null));
        assertFalse(validator.isValid("user!name", null));
    }
}
