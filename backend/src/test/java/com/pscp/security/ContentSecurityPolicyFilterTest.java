package com.pscp.security;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

class ContentSecurityPolicyFilterTest {

    private ContentSecurityPolicyFilter filter;

    @BeforeEach
    void setUp() {
        filter = new ContentSecurityPolicyFilter();
        ReflectionTestUtils.setField(filter, "scriptSrc", "");
        ReflectionTestUtils.setField(filter, "styleSrc", "");
    }

    @Test
    void doesNotRewriteJavaScriptAssets() throws Exception {
        // A JS bundle legitimately contains "<script>" inside strings/templates.
        // Rewriting it byte-for-byte corrupts the bundle and the whole SPA fails
        // to parse ("Unexpected token 'if'").
        String js = "const html = \"<script>alert('x')</script>\";function f(){if(1){return 2}}\n";
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/assets/index-abc123.js");
        MockHttpServletResponse response = new MockHttpServletResponse();

        FilterChain chain = (req, res) -> {
            res.setContentType("text/javascript");
            res.getOutputStream().write(js.getBytes(StandardCharsets.UTF_8));
        };

        filter.doFilter(request, response, chain);

        assertThat(response.getContentAsByteArray()).isEqualTo(js.getBytes(StandardCharsets.UTF_8));
        assertThat(response.getHeader("Content-Security-Policy")).isNotBlank();
    }

    @Test
    void addsNonceToScriptTagsInHtmlDocuments() throws Exception {
        String html = "<html><head><script src=\"/assets/app.js\"></script></head><body>ok</body></html>";
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/");
        MockHttpServletResponse response = new MockHttpServletResponse();

        FilterChain chain = (req, res) -> {
            res.setContentType("text/html");
            res.getOutputStream().write(html.getBytes(StandardCharsets.UTF_8));
        };

        filter.doFilter(request, response, chain);

        String body = response.getContentAsString();
        assertThat(body).contains("<script nonce=\"");
        assertThat(body).contains("src=\"/assets/app.js\"");
    }
}
