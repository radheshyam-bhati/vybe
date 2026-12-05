package com.pscp.security;

import com.pscp.entity.Admin;
import com.pscp.service.AdminSessionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
public class AdminAuthFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(AdminAuthFilter.class);
    private static final String SESSION_COOKIE = "admin_session";

    private final AdminSessionService sessionService;

    public AdminAuthFilter(AdminSessionService sessionService) {
        this.sessionService = sessionService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String token = extractSessionToken(request);

        if (token != null) {
            try {
                Admin admin = sessionService.validateSession(token);
                if (admin != null) {
                    var linkedUser = admin.getUser();
                    if (linkedUser == null || !linkedUser.isActive()) {
                        log.warn("Admin linked user is deactivated: {}", admin.getId());
                        clearSessionCookie(response);
                        filterChain.doFilter(request, response);
                        return;
                    }
                    List<SimpleGrantedAuthority> authorities = List.of(
                            new SimpleGrantedAuthority("ROLE_" + admin.getRole()));
                    var authentication = new UsernamePasswordAuthenticationToken(
                            admin.getUser().getId().toString(), null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                } else {
                    clearSessionCookie(response);
                }
            } catch (Exception e) {
                log.warn("Session validation failed: {}", e.getMessage());
                clearSessionCookie(response);
            }
        }

        filterChain.doFilter(request, response);
    }

    private String extractSessionToken(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null)
            return null;

        for (Cookie cookie : cookies) {
            if (SESSION_COOKIE.equals(cookie.getName())) {
                String value = cookie.getValue();
                return (value != null && !value.isEmpty()) ? value : null;
            }
        }
        return null;
    }

    private void clearSessionCookie(HttpServletResponse response) {
        Cookie cookie = new Cookie(SESSION_COOKIE, "");
        cookie.setHttpOnly(true);
        cookie.setSecure(true);
        cookie.setPath("/");
        cookie.setMaxAge(0);
        response.addCookie(cookie);
    }
}
