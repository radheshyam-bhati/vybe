package com.pscp.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Regression tests for the security headers emitted by {@link SecurityConfig}.
 *
 * <p>The Cross-Origin-Opener-Policy value matters for Google Identity
 * Services: the sign-in popup posts the ID token back to the opener via
 * {@code window.postMessage}, which a strict {@code same-origin} COOP blocks
 * ("Cross-Origin-Opener-Policy policy would block the window.postMessage
 * call" in the console, and the popup silently fails to deliver its result).
 * The header must therefore be {@code same-origin-allow-popups}.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityHeadersTest {

    @Autowired
    private MockMvc mockMvc;

    private String coopHeader(MvcResult result) {
        return result.getResponse().getHeader("Cross-Origin-Opener-Policy");
    }

    @Nested
    @DisplayName("Cross-Origin-Opener-Policy")
    class CrossOriginOpenerPolicy {

        @Test
        @DisplayName("should be present on API responses")
        void presentOnApiResponses() throws Exception {
            MvcResult result = mockMvc.perform(get("/api/health"))
                    .andExpect(status().isOk())
                    .andReturn();
            assertThat(coopHeader(result)).isNotBlank();
        }

        @Test
        @DisplayName("must be same-origin-allow-popups so the Google sign-in popup can postMessage back")
        void allowsPopupsForGoogleSignIn() throws Exception {
            MvcResult result = mockMvc.perform(get("/api/health"))
                    .andExpect(status().isOk())
                    .andReturn();
            // Regression: "same-origin" blocks the GSI popup's
            // window.postMessage channel and silently breaks Google sign-in.
            assertThat(coopHeader(result)).isEqualTo("same-origin-allow-popups");
        }

        @Test
        @DisplayName("should be present on the CSRF endpoint used by every page load")
        void presentOnCsrfEndpoint() throws Exception {
            MvcResult result = mockMvc.perform(get("/api/csrf"))
                    .andExpect(status().isOk())
                    .andReturn();
            assertThat(coopHeader(result)).isEqualTo("same-origin-allow-popups");
        }
    }
}
