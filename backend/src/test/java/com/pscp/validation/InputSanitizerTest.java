package com.pscp.validation;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class InputSanitizerTest {

    @Test
    void sanitizeStripsHtmlTags() {
        assertEquals("hello", InputSanitizer.sanitize("<p>hello</p>"));
    }

    @Test
    void sanitizeStripsScriptBlocks() {
        assertEquals("safe", InputSanitizer.sanitize("<script>alert('xss')</script>safe"));
    }

    @Test
    void sanitizeStripsEventHandlers() {
        assertEquals("click", InputSanitizer.sanitize("<div onclick=\"alert(1)\">click</div>"));
    }

    @Test
    void sanitizeRemovesNullBytes() {
        assertEquals("clean", InputSanitizer.sanitize("cl\u0000ean"));
    }

    @Test
    void sanitizeRemovesControlChars() {
        assertEquals("text", InputSanitizer.sanitize("te\u0000xt"));
    }

    @Test
    void sanitizeReplacesCrlfWithSpace() {
        assertEquals("a b", InputSanitizer.sanitize("a\r\nb"));
    }

    @Test
    void sanitizeRemovesInvisibleUnicode() {
        assertEquals("visible", InputSanitizer.sanitize("vis\u200Bible"));
    }

    @Test
    void sanitizeCollapsesExcessWhitespace() {
        assertEquals("a b", InputSanitizer.sanitize("a    b"));
    }

    @Test
    void sanitizeNormalizesUnicode() {
        String composed = "\u00C5";  // Å (single codepoint)
        String decomposed = "A\u030A"; // A + combining ring above
        assertEquals(InputSanitizer.sanitize(composed), InputSanitizer.sanitize(decomposed));
    }

    @Test
    void sanitizeTrimsWhitespace() {
        assertEquals("hello", InputSanitizer.sanitize("  hello  "));
    }

    @Test
    void sanitizeReturnsNullForNullInput() {
        assertNull(InputSanitizer.sanitize(null));
    }

    @Test
    void sanitizeEmailStripsSpacesAndLowercases() {
        assertEquals("test@example.com", InputSanitizer.sanitizeEmail("  TEST@Example.com  "));
    }

    @Test
    void sanitizeEmailRemovesInvalidChars() {
        String result = InputSanitizer.sanitizeEmail("t e<s>t@example.com");
        assertTrue(result.contains("@"));
        assertFalse(result.contains("<"));
        assertFalse(result.contains(">"));
    }

    @Test
    void sanitizeUsernameStripsInvalidChars() {
        assertEquals("user.name", InputSanitizer.sanitizeUsername("User.Name!@#"));
    }

    @Test
    void sanitizeUsernameLowercases() {
        assertEquals("username", InputSanitizer.sanitizeUsername("UserName"));
    }

    @Test
    void sanitizeDisplayNameKeepsAllowedChars() {
        assertEquals("John O'Brien", InputSanitizer.sanitizeDisplayName("John O'Brien"));
    }

    @Test
    void sanitizeDisplayNameStripsHtml() {
        assertEquals("hello", InputSanitizer.sanitizeDisplayName("<b>hello</b>"));
    }
}
