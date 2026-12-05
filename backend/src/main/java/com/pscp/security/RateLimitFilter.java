package com.pscp.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
@Order(1)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);

    private static final Set<String> AUTH_PATHS = Set.of(
        "/api/auth/login",
        "/api/auth/signup",
        "/api/auth/forgot-password",
        "/api/auth/reset-password",
        "/api/auth/resend-verification",
        "/api/admin/login"
    );

    private static final Set<String> MESSAGE_SEND_PATHS = Set.of(
        "/api/messages"
    );

    private static final Set<String> FILE_UPLOAD_PATHS = Set.of(
        "/api/attachments/upload",
        "/api/files/upload"
    );

    @Value("${vybe.rate-limit.max-requests:200}")
    private int maxRequests;

    @Value("${vybe.rate-limit.window-seconds:60}")
    private int windowSeconds;

    @Value("${vybe.rate-limit.auth-max-requests:10}")
    private int authMaxRequests;

    @Value("${vybe.rate-limit.auth-window-seconds:60}")
    private int authWindowSeconds;

    private final Map<String, TokenBucket> buckets = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {

        String path = request.getRequestURI();

        if (!path.startsWith("/api/") || path.equals("/api/health") || path.equals("/api/csrf")
                || path.equals("/api/push/vapid-public-key")) {
            chain.doFilter(request, response);
            return;
        }

        String clientIp = getClientIp(request);
        String method = request.getMethod();

        RateLimit limit = getRateLimit(path, method);
        if (limit == null) {
            chain.doFilter(request, response);
            return;
        }

        String key = clientIp + ":" + limit.name;
        TokenBucket bucket = buckets.computeIfAbsent(key,
                k -> new TokenBucket(limit.capacity, limit.windowSeconds));

        if (!bucket.tryConsume()) {
            log.warn("Rate limit exceeded for IP: {} path: {} ({} limit)", clientIp, path, limit.name);
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(limit.windowSeconds));
            response.setContentType("application/json");
            response.getWriter().write(
                "{\"success\":false,\"message\":\"Too many requests. Please try again later.\"}"
            );
            return;
        }

        chain.doFilter(request, response);
    }

    private RateLimit getRateLimit(String path, String method) {
        if (AUTH_PATHS.contains(path)) {
            return new RateLimit("auth", authMaxRequests, authWindowSeconds);
        }
        if (MESSAGE_SEND_PATHS.contains(path) && "POST".equalsIgnoreCase(method)) {
            return new RateLimit("message", 30, 60);
        }
        if (FILE_UPLOAD_PATHS.contains(path) && "POST".equalsIgnoreCase(method)) {
            return new RateLimit("file_upload", 10, 60);
        }
        return new RateLimit("general", maxRequests, windowSeconds);
    }

    private String getClientIp(HttpServletRequest request) {
        String xf = request.getHeader("X-Forwarded-For");
        if (xf != null && !xf.isBlank()) {
            return xf.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    private record RateLimit(String name, int capacity, int windowSeconds) {}

    private static class TokenBucket {
        private final int maxTokens;
        private final long windowSeconds;
        private double tokens;
        private long lastRefillMillis;

        TokenBucket(int maxTokens, long windowSeconds) {
            this.maxTokens = maxTokens;
            this.windowSeconds = windowSeconds;
            this.tokens = maxTokens;
            this.lastRefillMillis = System.currentTimeMillis();
        }

        synchronized boolean tryConsume() {
            refill();
            if (tokens >= 1.0) {
                tokens -= 1.0;
                return true;
            }
            return false;
        }

        private void refill() {
            long now = System.currentTimeMillis();
            double elapsedSeconds = (now - lastRefillMillis) / 1000.0;
            double rate = (double) maxTokens / windowSeconds;
            tokens = Math.min(maxTokens, tokens + elapsedSeconds * rate);
            lastRefillMillis = now;
        }
    }
}
