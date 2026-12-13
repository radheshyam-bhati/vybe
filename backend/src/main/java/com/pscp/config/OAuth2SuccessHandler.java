package com.pscp.config;

import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.DesktopAuthCodeService;
import com.pscp.service.SecurityLogger;
import com.pscp.service.SessionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

@Component
public class OAuth2SuccessHandler implements AuthenticationSuccessHandler {

    private static final String SESSION_COOKIE = "__Host-user_session";
    private static final int COOKIE_MAX_AGE_DAYS = 30;

    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final SessionService sessionService;
    private final SecurityLogger securityLogger;
    private final DesktopAuthCodeService desktopAuthCodeService;

    public OAuth2SuccessHandler(UserRepository userRepository,
                                DeviceRepository deviceRepository,
                                SessionService sessionService,
                                SecurityLogger securityLogger,
                                DesktopAuthCodeService desktopAuthCodeService) {
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.sessionService = sessionService;
        this.securityLogger = securityLogger;
        this.desktopAuthCodeService = desktopAuthCodeService;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException {
        OAuth2AuthenticationToken oauthToken = (OAuth2AuthenticationToken) authentication;
        OAuth2User oauthUser = oauthToken.getPrincipal();
        String provider = oauthToken.getAuthorizedClientRegistrationId();

        Map<String, Object> attributes = oauthUser.getAttributes();
        String email = extractEmail(attributes, provider);
        String name = extractName(attributes, provider);
        String providerId = oauthUser.getName();

        if (email == null) {
            response.sendRedirect("/login?error=email_required");
            return;
        }

        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null) {
            user = new User();
            user.setEmail(email);
            String baseUsername = email.split("@")[0].replaceAll("[^a-zA-Z0-9]", "");
            if (baseUsername.isEmpty()) baseUsername = "user";
            String username = baseUsername;
            int counter = 1;
            while (userRepository.findByUsername(username).isPresent()) {
                username = baseUsername + counter++;
            }
            user.setUsername(username);
            user.setDisplayName(name != null ? name : username);
            user.setEmailVerified(true);
            user.setProvider(provider);
            user.setProviderId(providerId);
            user = userRepository.save(user);

            securityLogger.log("SIGNUP_COMPLETED_" + provider.toUpperCase(), user.getEmail(), user.getId(),
                    request.getRemoteAddr(), request.getHeader("User-Agent"), "/oauth2/" + provider);
        } else {
            if (!user.isActive()) {
                response.sendRedirect("/login?error=account_disabled");
                return;
            }
            if (!provider.equals(user.getProvider())) {
                user.setProvider(provider);
                user.setProviderId(providerId);
                user.setEmailVerified(true);
                user = userRepository.save(user);
            }
        }

        String ipAddress = request.getRemoteAddr();
        String userAgent = request.getHeader("User-Agent");

        Device device = new Device();
        device.setUser(user);
        device.setDeviceUuid(UUID.randomUUID().toString());
        device.setDeviceName(provider + " OAuth");
        device.setTrusted(true);
        device = deviceRepository.save(device);

        String rawToken = sessionService.createSession(user, device, ipAddress, userAgent);

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                .sameSite("Strict")
                .build();

        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        securityLogger.log("LOGIN_SUCCESS_" + provider.toUpperCase(), user.getEmail(), user.getId(),
                ipAddress, userAgent, "/oauth2/" + provider);

        boolean isDesktopOAuth = false;
        if (request.getCookies() != null) {
            for (var c : request.getCookies()) {
                if ("vybe_desktop_oauth".equals(c.getName()) && "1".equals(c.getValue())) {
                    isDesktopOAuth = true;
                    break;
                }
            }
        }
        if (isDesktopOAuth) {
            ResponseCookie clearCookie = ResponseCookie.from("vybe_desktop_oauth", "")
                    .httpOnly(true)
                    .secure(true)
                    .path("/")
                    .maxAge(0)
                    .sameSite("Lax")
                    .build();
            response.addHeader(HttpHeaders.SET_COOKIE, clearCookie.toString());
            String desktopCode = desktopAuthCodeService.createCode(user.getId());
            response.sendRedirect("/login?desktop_auth=1&desktop_code=" +
                    java.net.URLEncoder.encode(desktopCode, java.nio.charset.StandardCharsets.UTF_8));
            return;
        }

        response.sendRedirect("/");
    }

    private String extractEmail(Map<String, Object> attributes, String provider) {
        if ("google".equals(provider)) {
            return (String) attributes.get("email");
        }
        if ("github".equals(provider)) {
            return (String) attributes.get("email");
        }
        return null;
    }

    private String extractName(Map<String, Object> attributes, String provider) {
        if ("google".equals(provider)) {
            return (String) attributes.get("name");
        }
        if ("github".equals(provider)) {
            return (String) attributes.get("login");
        }
        return null;
    }
}
