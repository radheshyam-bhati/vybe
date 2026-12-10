package com.pscp.security;

import com.pscp.entity.User;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Populates Spring SecurityContext from the {@code __Host-user_session} cookie
 * so {@code vybe.security.strict-api-auth=true} in production accepts
 * authenticated user sessions on {@code /api/**}.
 */
@Component
public class UserAuthFilter extends OncePerRequestFilter {

    private final UserSessionExtractor sessionExtractor;

    public UserAuthFilter(ObjectProvider<UserSessionExtractor> sessionExtractorProvider) {
        this.sessionExtractor = sessionExtractorProvider.getIfAvailable();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        if (sessionExtractor != null && SecurityContextHolder.getContext().getAuthentication() == null) {
            try {
                User user = sessionExtractor.extractUser(request).orElse(null);
                if (user != null && user.isActive()) {
                    var auth = new UsernamePasswordAuthenticationToken(
                            user.getId().toString(),
                            null,
                            List.of(new SimpleGrantedAuthority("ROLE_USER"))
                    );
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            } catch (Exception ignored) {
                // Leave SecurityContext unauthenticated; entry point / controller handles 401.
            }
        }

        filterChain.doFilter(request, response);
    }
}
