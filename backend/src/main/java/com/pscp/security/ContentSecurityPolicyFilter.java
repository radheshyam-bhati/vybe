package com.pscp.security;

import jakarta.servlet.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Pattern;

@Component
@Order(0)
public class ContentSecurityPolicyFilter implements Filter {

    private static final SecureRandom RANDOM = new SecureRandom();

    private static final Pattern SCRIPT_TAG = Pattern.compile(
        "<script(?![^>]*\\bnonce\\s*=)([^>]*)>",
        Pattern.CASE_INSENSITIVE
    );

    @Value("${vybe.csp.script-src:}")
    private String scriptSrc;

    @Value("${vybe.csp.style-src:}")
    private String styleSrc;

    private String resolvePolicy(String nonce) {
        String scripts = scriptSrc.isBlank()
            ? "'self' 'nonce-" + nonce + "'"
            : scriptSrc.replace("{nonce}", nonce);
        String styles = styleSrc.isBlank()
            ? "'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com"
            : styleSrc.replace("{nonce}", nonce);
        return "default-src 'self'; " +
            "script-src " + scripts + "; " +
            "style-src " + styles + "; " +
            "font-src 'self' https://fonts.gstatic.com; " +
            "img-src 'self' data: blob: https://www.gstatic.com https://lh3.googleusercontent.com; " +
            "connect-src 'self' ws: wss: https://accounts.google.com https://*.livekit.cloud https://fonts.googleapis.com https://fonts.gstatic.com; " +
            "media-src 'self' blob:; " +
            "frame-src 'self' https://accounts.google.com;";
    }

    private static boolean isHtmlPath(String path) {
        int lastSlash = path.lastIndexOf('/');
        String lastSegment = path.substring(lastSlash + 1);
        // Only extension-less SPA routes ("/", "/login") and explicit .html documents
        // are HTML. Anything else ("/assets/app.js", "/swagger-ui/app.css", images,
        // fonts) must be streamed untouched: rewriting a JS bundle corrupts it.
        if (lastSegment.isEmpty() || path.endsWith(".html")) {
            return true;
        }
        return lastSegment.indexOf('.') < 0;
    }

    private static String generateNonce() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return Base64.getEncoder().encodeToString(b);
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {

        String nonce = generateNonce();

        HttpServletResponse resp = (HttpServletResponse) response;
        resp.setHeader("Content-Security-Policy", resolvePolicy(nonce));

        HttpServletRequest req = (HttpServletRequest) request;
        String path = req.getRequestURI();
        boolean isHtmlPage = path != null
                && !path.startsWith("/api/")
                && !path.startsWith("/ws/")
                && !path.equals("/health")
                && isHtmlPath(path);

        if (isHtmlPage) {
            CspResponseWrapper wrapped = new CspResponseWrapper(resp, nonce);
            try {
                chain.doFilter(request, wrapped);
            } finally {
                wrapped.finish();
            }
        } else {
            chain.doFilter(request, response);
        }
    }

    private static class CspResponseWrapper extends HttpServletResponseWrapper {
        private final String nonce;
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream(4096);
        private PrintWriter writer;
        private boolean finished;

        CspResponseWrapper(HttpServletResponse response, String nonce) {
            super(response);
            this.nonce = nonce;
        }

        @Override
        public PrintWriter getWriter() {
            if (writer == null) {
                writer = new PrintWriter(new OutputStreamWriter(buffer, StandardCharsets.UTF_8));
            }
            return writer;
        }

        @Override
        public ServletOutputStream getOutputStream() {
            return new ServletOutputStream() {
                @Override
                public void write(int b) { buffer.write(b); }
                @Override
                public boolean isReady() { return true; }
                @Override
                public void setWriteListener(jakarta.servlet.WriteListener l) {}
            };
        }

        void finish() throws IOException {
            if (finished) return;
            finished = true;
            if (writer != null) writer.flush();
            byte[] raw = buffer.toByteArray();
            if (raw.length == 0) return;

            if (super.isCommitted()) {
                return;
            }

            String contentType = super.getContentType();
            if (contentType == null || !contentType.toLowerCase().contains("text/html")) {
                // Not an HTML document (e.g. a mislabelled asset): pass bytes through
                // unchanged instead of running the <script> rewrite over them.
                super.setContentLength(raw.length);
                try (ServletOutputStream os = super.getOutputStream()) {
                    os.write(raw);
                    os.flush();
                }
                return;
            }

            String body = new String(raw, StandardCharsets.UTF_8);
            String patched = SCRIPT_TAG.matcher(body).replaceAll("<script nonce=\"" + nonce + "\"$1>");
            byte[] out = patched.getBytes(StandardCharsets.UTF_8);
            super.resetBuffer();
            super.setContentLength(out.length);
            try (ServletOutputStream os = super.getOutputStream()) {
                os.write(out);
                os.flush();
            }
        }
    }
}
