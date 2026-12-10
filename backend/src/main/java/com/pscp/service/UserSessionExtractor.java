package com.pscp.service;

import com.pscp.entity.User;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;

import java.util.Optional;

@Component
public class UserSessionExtractor {

    private static final String SESSION_COOKIE = "__Host-user_session";

    private final SessionService sessionService;

    public UserSessionExtractor(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    public Optional<User> extractUser(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return Optional.empty();

        for (Cookie cookie : cookies) {
            if (SESSION_COOKIE.equals(cookie.getName())) {
                String token = cookie.getValue();
                if (token != null && !token.isEmpty()) {
                    return sessionService.validateSession(token);
                }
            }
        }
        return Optional.empty();
    }
}
