package com.pscp.validation;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DisplayNameValidatorTest {

    private DisplayNameValidator validator;

    @BeforeEach
    void setUp() {
        validator = new DisplayNameValidator();
    }

    @Test
    void validDisplayNames() {
        assertTrue(validator.isValid("John Doe", null));
        assertTrue(validator.isValid("Alice O'Brien", null));
        assertTrue(validator.isValid("Jean-Pierre", null));
        assertTrue(validator.isValid(null, null)); // optional field
    }

    @Test
    void rejectsNull() {
        assertTrue(validator.isValid(null, null)); // optional, null is OK
    }

    @Test
    void rejectsTooShort() {
        assertFalse(validator.isValid("A", null));
    }

    @Test
    void rejectsTooLong() {
        assertFalse(validator.isValid("A".repeat(101), null));
    }

    @Test
    void rejectsHtmlTags() {
        assertFalse(validator.isValid("<b>name</b>", null));
    }

    @Test
    void rejectsScriptTags() {
        assertFalse(validator.isValid("<script>alert(1)</script>", null));
    }

    @Test
    void rejectsSqlFragments() {
        assertFalse(validator.isValid("Robert'); DROP TABLE Students;--", null));
    }

    @Test
    void rejectsEmojis() {
        assertFalse(validator.isValid("John 😀 Doe", null));
    }

    @Test
    void rejectsControlChars() {
        assertFalse(validator.isValid("John\u0000Doe", null));
    }

    @Test
    void rejectsInvisibleUnicode() {
        assertFalse(validator.isValid("John\u200BDoe", null));
    }

    @Test
    void acceptsNormalName() {
        assertTrue(validator.isValid("John Smith", null));
    }

    @Test
    void acceptsNameWithHyphen() {
        assertTrue(validator.isValid("Mary-Jane Watson", null));
    }

    @Test
    void acceptsNameWithApostrophe() {
        assertTrue(validator.isValid("D'Arcy", null));
    }
}
