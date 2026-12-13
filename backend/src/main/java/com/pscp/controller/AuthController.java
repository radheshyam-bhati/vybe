package com.pscp.controller;

import com.pscp.dto.*;
import com.pscp.entity.Device;
import com.pscp.entity.EmailVerificationToken;
import com.pscp.entity.PasswordResetToken;
import com.pscp.entity.User;
import com.pscp.repository.BackupCodeRepository;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.EmailVerificationTokenRepository;
import com.pscp.repository.PasswordResetTokenRepository;
import com.pscp.repository.UserRepository;
import com.pscp.service.AuthSecurityService;
import com.pscp.service.DesktopAuthCodeService;
import com.pscp.service.InvitationService;
import com.pscp.service.LoginService;
import com.pscp.service.MfaService;
import com.pscp.service.SecurityLogger;
import com.pscp.service.SessionService;
import com.pscp.service.TokenService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Value;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Authentication", description = "User signup, login, logout, email verification, password reset")
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String SESSION_COOKIE = "__Host-user_session";
    private static final int COOKIE_MAX_AGE_DAYS = 30;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DesktopAuthCodeService desktopAuthCodeService;

    private DesktopAuthCodeService getDesktopAuthCodeService() {
        if (desktopAuthCodeService == null) {
            desktopAuthCodeService = new DesktopAuthCodeService();
        }
        return desktopAuthCodeService;
    }

    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final SessionService sessionService;
    private final UserSessionExtractor sessionExtractor;
    private final PasswordEncoder passwordEncoder;
    private final LoginService loginService;
    private final AuthSecurityService authSecurityService;
    private final SecurityLogger securityLogger;
    private final TokenService tokenService;
    private final MfaService mfaService;
    private final BackupCodeRepository backupCodeRepository;
    private final InvitationService invitationService;

    @Value("${vybe.auth.google.client-id:}")
    private String googleClientId;

    private volatile GoogleIdTokenVerifier cachedGoogleVerifier;

    public AuthController(UserRepository userRepository,
            DeviceRepository deviceRepository,
            EmailVerificationTokenRepository emailVerificationTokenRepository,
            PasswordResetTokenRepository passwordResetTokenRepository,
            SessionService sessionService,
            UserSessionExtractor sessionExtractor,
            PasswordEncoder passwordEncoder,
            LoginService loginService,
            AuthSecurityService authSecurityService,
            SecurityLogger securityLogger,
            TokenService tokenService,
            MfaService mfaService,
            BackupCodeRepository backupCodeRepository,
            ObjectProvider<InvitationService> invitationServiceProvider) {
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.emailVerificationTokenRepository = emailVerificationTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.sessionService = sessionService;
        this.sessionExtractor = sessionExtractor;
        this.passwordEncoder = passwordEncoder;
        this.loginService = loginService;
        this.authSecurityService = authSecurityService;
        this.securityLogger = securityLogger;
        this.tokenService = tokenService;
        this.mfaService = mfaService;
        this.backupCodeRepository = backupCodeRepository;
        this.invitationService = invitationServiceProvider.getIfAvailable();
    }

    @PostMapping("/signup")
    public ResponseEntity<?> signup(@Valid @RequestBody SignupRequest request,
            HttpServletRequest httpRequest) {
        if (userRepository.findByEmail(request.getEmail()).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "Email already in use."));
        }
        if (userRepository.findByUsername(request.getUsername()).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", "Username already taken."));
        }

        User user = new User();
        user.setEmail(request.getEmail());
        user.setUsername(request.getUsername());
        user.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        user.setDisplayName(request.getDisplayName() != null ? request.getDisplayName() : request.getUsername());
        user = userRepository.save(user);
        if (invitationService != null) {
            invitationService.redeemForNewUser(user, request.getInviteToken());
        }

        String rawToken = tokenService.generateToken();
        EmailVerificationToken verificationToken = new EmailVerificationToken();
        verificationToken.setUser(user);
        verificationToken.setToken(tokenService.hashToken(rawToken));
        verificationToken.setExpiresAt(Instant.now().plus(Duration.ofHours(48)));
        emailVerificationTokenRepository.save(verificationToken);

        securityLogger.log("SIGNUP_COMPLETED", user.getEmail(), user.getId(),
                httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/auth/signup");

        Device device = new Device();
        device.setUser(user);
        device.setDeviceUuid(UUID.randomUUID().toString());
        device.setDeviceName("Web Browser");
        device.setTrusted(true);
        device = deviceRepository.save(device);

        String rawSessionToken = sessionService.createSession(
                user, device, httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"));

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawSessionToken)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                .sameSite("Strict")
                .build();

        return ResponseEntity.status(201)
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "data", UserDto.fromEntity(user)));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<?> resendVerification(@Valid @RequestBody ResendVerificationRequest request,
            HttpServletRequest httpRequest) {
        var userOpt = userRepository.findByEmail(request.getEmail());
        if (userOpt.isEmpty()) {
            return ResponseEntity.ok(
                    Map.of("success", true, "message", "If the account exists, a verification link has been sent."));
        }

        User user = userOpt.get();
        if (user.isEmailVerified()) {
            return ResponseEntity.ok(Map.of("success", true, "message", "Email already verified."));
        }

        String rawToken = tokenService.generateToken();
        EmailVerificationToken verificationToken = new EmailVerificationToken();
        verificationToken.setUser(user);
        verificationToken.setToken(tokenService.hashToken(rawToken));
        verificationToken.setExpiresAt(Instant.now().plus(Duration.ofHours(48)));
        emailVerificationTokenRepository.save(verificationToken);

        return ResponseEntity
                .ok(Map.of("success", true, "message", "If the account exists, a verification link has been sent."));
    }

    @PostMapping("/verify-email")
    public ResponseEntity<?> verifyEmail(@Valid @RequestBody VerifyEmailRequest request,
            HttpServletRequest httpRequest) {
        String tokenHash = tokenService.hashToken(request.getToken());
        var opt = emailVerificationTokenRepository.findByToken(tokenHash);
        if (opt.isEmpty() || opt.get().isUsed() || opt.get().getExpiresAt().isBefore(Instant.now())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid or expired token."));
        }

        EmailVerificationToken verificationToken = opt.get();
        verificationToken.setUsed(true);
        emailVerificationTokenRepository.save(verificationToken);

        User user = verificationToken.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);

        securityLogger.log("EMAIL_VERIFIED", user.getEmail(), user.getId(),
                httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/auth/verify-email");

        return ResponseEntity.ok(Map.of("success", true, "message", "Email verified."));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest) {
        String ipAddress = httpRequest.getRemoteAddr();
        String userAgent = httpRequest.getHeader("User-Agent");
        String endpoint = "/api/auth/login";

        var result = loginService.authenticate(
                request.getLogin(), request.getPassword(),
                ipAddress, userAgent, endpoint);

        if (!result.success()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", result.errorMessage(),
                    "accountNotFound", result.accountNotFound()));
        }

        User user = result.user();

        if (user.isMfaEnabled()) {
            Device device = findOrCreateDevice(user, request, httpRequest);
            if (!mfaService.isDeviceTrusted(user, device)) {
                String mfaToken = mfaService.createMfaToken(user.getId(), device.getId());
                return ResponseEntity.ok(Map.of("success", true, "mfaRequired", true,
                        "mfaToken", mfaToken, "deviceUuid", device.getDeviceUuid()));
            }
        }

        Device device = findOrCreateDevice(user, request, httpRequest);
        String rawToken = sessionService.createSession(user, device, ipAddress, userAgent);

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                .sameSite("Strict")
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "data", Map.of(
                        "user", UserDto.fromEntity(user),
                        "deviceUuid", device.getDeviceUuid())));
    }

    @PostMapping("/login/mfa")
    public ResponseEntity<?> loginMfa(@Valid @RequestBody MfaLoginRequest request,
            HttpServletRequest httpRequest) {
        var mfaDataOpt = mfaService.validateMfaToken(request.getMfaToken());
        if (mfaDataOpt.isEmpty()) {
            return ResponseEntity.status(401)
                    .body(Map.of("success", false, "message", "Invalid or expired MFA token."));
        }

        var mfaData = mfaDataOpt.get();
        User user = userRepository.findById(mfaData.userId()).orElse(null);
        if (user == null || !user.isActive()) {
            return ResponseEntity.status(401)
                    .body(Map.of("success", false, "message", "Invalid or expired MFA token."));
        }

        boolean codeValid = mfaService.verifyCode(user, request.getCode())
                || verifyBackupCode(user, request.getCode());

        if (!codeValid) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Invalid verification code."));
        }

        Device device = deviceRepository.findById(mfaData.deviceId()).orElse(null);
        if (device == null) {
            return ResponseEntity.status(401)
                    .body(Map.of("success", false, "message", "Device not found. Please login again."));
        }

        if (request.isTrustDevice()) {
            mfaService.trustDevice(user, device);
        }

        String ipAddress = httpRequest.getRemoteAddr();
        String userAgent = httpRequest.getHeader("User-Agent");
        String rawToken = sessionService.createSession(user, device, ipAddress, userAgent);

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                .sameSite("Strict")
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "data", Map.of(
                        "user", UserDto.fromEntity(user),
                        "deviceUuid", device.getDeviceUuid())));
    }

    @PostMapping("/google")
    public ResponseEntity<?> loginWithGoogle(@Valid @RequestBody GoogleLoginRequest request, HttpServletRequest httpRequest) {
        if (googleClientId == null || googleClientId.isEmpty() || "YOUR_GOOGLE_CLIENT_ID".equals(googleClientId)) {
            // 503 (not 500): the request is valid — the server is simply missing
            // its GOOGLE_CLIENT_ID configuration.
            return ResponseEntity.status(503).body(Map.of("success", false, "message", "Google authentication is not configured on this server."));
        }

        try {
            GoogleIdTokenVerifier verifier = getGoogleVerifier();

            GoogleIdToken idToken = verifier.verify(request.getIdToken());
            if (idToken != null) {
                GoogleIdToken.Payload payload = idToken.getPayload();
                String email = payload.getEmail();
                String name = (String) payload.get("name");
                String googleId = payload.getSubject();

                User user = userRepository.findByEmail(email).orElse(null);
                if (user == null) {
                    // Create new user
                    user = new User();
                    user.setEmail(email);
                    // generate a unique username based on email prefix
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
                    user.setProvider("google");
                    user.setProviderId(googleId);
                    user = userRepository.save(user);
                    if (invitationService != null) {
                        invitationService.redeemForNewUser(user, null);
                    }

                    securityLogger.log("SIGNUP_COMPLETED_GOOGLE", user.getEmail(), user.getId(),
                            httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/auth/google");
                } else {
                    if ("local".equals(user.getProvider()) && user.getProviderId() == null) {
                        // Link account if they previously signed up with email
                        user.setProvider("google");
                        user.setProviderId(googleId);
                        user.setEmailVerified(true);
                        user = userRepository.save(user);
                        if (invitationService != null) {
                            invitationService.redeemForNewUser(user, null);
                        }
                    }
                }

                if (!user.isActive()) {
                    return ResponseEntity.status(401).body(Map.of("success", false, "message", "Account is disabled."));
                }

                String ipAddress = httpRequest.getRemoteAddr();
                String userAgent = httpRequest.getHeader("User-Agent");
                
                LoginRequest mockRequest = new LoginRequest();
                mockRequest.setRememberDevice(request.isRememberDevice());
                mockRequest.setDeviceUuid(request.getDeviceUuid());
                Device device = findOrCreateDevice(user, mockRequest, httpRequest);
                String rawToken = sessionService.createSession(user, device, ipAddress, userAgent);

                ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                        .httpOnly(true)
                        .secure(true)
                        .path("/")
                        .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                        .sameSite("Strict")
                        .build();

                securityLogger.log("LOGIN_SUCCESS_GOOGLE", user.getEmail(), user.getId(),
                        ipAddress, userAgent, "/api/auth/google");

                return ResponseEntity.ok()
                        .header(HttpHeaders.SET_COOKIE, cookie.toString())
                        .body(Map.of("success", true, "data", Map.of(
                                "user", UserDto.fromEntity(user),
                                "deviceUuid", device.getDeviceUuid())));
            } else {
                return ResponseEntity.status(401).body(Map.of("success", false, "message", "Invalid Google ID token."));
            }
        } catch (Exception e) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Authentication failed: " + e.getMessage()));
        }
    }

    /**
     * Starts Google OAuth2 directly in the user's default browser for the desktop app.
     * Sets a short-lived cookie so OAuth2SuccessHandler returns a vybe:// handoff code.
     */
    @GetMapping("/google/desktop")
    public ResponseEntity<Void> startDesktopGoogleOAuth() {
        ResponseCookie flag = ResponseCookie.from("vybe_desktop_oauth", "1")
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofMinutes(5))
                .sameSite("Lax")
                .build();
        return ResponseEntity.status(302)
                .header(HttpHeaders.SET_COOKIE, flag.toString())
                .header(HttpHeaders.LOCATION, "/oauth2/authorization/google")
                .build();
    }

    /**
     * Issues a short-lived, single-use handoff code for the authenticated browser user
     * so the Vybe desktop app can complete sign-in via vybe://auth?code=... without
     * opening Google/signup popups inside Electron.
     */
    @PostMapping("/desktop-code")
    public ResponseEntity<?> createDesktopCode(HttpServletRequest httpRequest) {
        User user = sessionExtractor.extractUser(httpRequest).orElse(null);
        if (user == null || !user.isActive()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Authentication required."));
        }
        String code = getDesktopAuthCodeService().createCode(user.getId());
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("code", code)));
    }

    /**
     * Exchanges a single-use desktop handoff code for a real desktop session cookie.
     */
    @PostMapping("/desktop-exchange")
    public ResponseEntity<?> exchangeDesktopCode(
            @RequestBody Map<String, String> body,
            HttpServletRequest httpRequest) {
        String code = body != null ? body.get("code") : null;
        if (code == null || code.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing desktop auth code."));
        }
        UUID userId = getDesktopAuthCodeService().consumeCode(code).orElse(null);
        if (userId == null) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Invalid or expired desktop auth code."));
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null || !user.isActive()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Account not found or disabled."));
        }
        String ipAddress = httpRequest.getRemoteAddr();
        String userAgent = httpRequest.getHeader("User-Agent");
        LoginRequest mockRequest = new LoginRequest();
        mockRequest.setRememberDevice(true);
        Device device = findOrCreateDevice(user, mockRequest, httpRequest);
        String rawToken = sessionService.createSession(user, device, ipAddress, userAgent);

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE, rawToken)
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(Duration.ofDays(COOKIE_MAX_AGE_DAYS))
                .sameSite("Strict")
                .build();

        securityLogger.log("LOGIN_SUCCESS_DESKTOP_HANDOFF", user.getEmail(), user.getId(),
                ipAddress, userAgent, "/api/auth/desktop-exchange");

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(Map.of("success", true, "data", Map.of(
                        "user", UserDto.fromEntity(user),
                        "deviceUuid", device.getDeviceUuid())));
    }

    private GoogleIdTokenVerifier getGoogleVerifier() {
        GoogleIdTokenVerifier v = cachedGoogleVerifier;
        if (v == null) {
            synchronized (this) {
                v = cachedGoogleVerifier;
                if (v == null) {
                    v = new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), GsonFactory.getDefaultInstance())
                            .setAudience(Collections.singletonList(googleClientId))
                            .build();
                    cachedGoogleVerifier = v;
                }
            }
        }
        return v;
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        return ResponseEntity.ok(Map.of("success", true, "data", UserDto.fromEntity(userOpt.get())));
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest httpRequest) {
        jakarta.servlet.http.Cookie[] cookies = httpRequest.getCookies();
        if (cookies != null) {
            for (var cookie : cookies) {
                if (SESSION_COOKIE.equals(cookie.getName())) {
                    sessionService.revokeSession(cookie.getValue());
                    break;
                }
            }
        }

        ResponseCookie clearCookie = ResponseCookie.from(SESSION_COOKIE, "")
                .httpOnly(true)
                .secure(true)
                .path("/")
                .maxAge(0)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, clearCookie.toString())
                .body(Map.of("success", true, "message", "Logged out."));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request,
            HttpServletRequest httpRequest) {
        var userOpt = userRepository.findByEmail(request.getEmail());
        if (userOpt.isEmpty()) {
            return ResponseEntity
                    .ok(Map.of("success", true, "message", "If the email exists, a reset link has been sent."));
        }

        User user = userOpt.get();
        String rawToken = tokenService.generateToken();
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setUser(user);
        resetToken.setToken(tokenService.hashToken(rawToken));
        resetToken.setExpiresAt(Instant.now().plus(Duration.ofHours(1)));
        passwordResetTokenRepository.save(resetToken);

        securityLogger.log("PASSWORD_RESET_REQUEST", user.getEmail(), user.getId(),
                httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/auth/forgot-password");

        return ResponseEntity
                .ok(Map.of("success", true, "message", "If the email exists, a reset link has been sent."));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody ResetPasswordRequest request,
            HttpServletRequest httpRequest) {
        String tokenHash = tokenService.hashToken(request.getToken());
        var opt = passwordResetTokenRepository.findByToken(tokenHash);
        if (opt.isEmpty() || opt.get().isUsed() || opt.get().getExpiresAt().isBefore(Instant.now())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid or expired token."));
        }

        PasswordResetToken resetToken = opt.get();
        resetToken.setUsed(true);
        passwordResetTokenRepository.save(resetToken);

        User user = resetToken.getUser();
        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);

        authSecurityService.unlockAccount(user.getId().toString());

        securityLogger.log("PASSWORD_RESET_COMPLETED", user.getEmail(), user.getId(),
                httpRequest.getRemoteAddr(), httpRequest.getHeader("User-Agent"), "/api/auth/reset-password");

        return ResponseEntity.ok(Map.of("success", true, "message", "Password reset successful."));
    }

    private boolean verifyBackupCode(User user, String code) {
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(code.toUpperCase().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            String codeHash = java.util.HexFormat.of().formatHex(hash);
            var codes = backupCodeRepository.findByUserIdAndUsedFalse(user.getId());
            for (var bc : codes) {
                if (bc.getCodeHash().equals(codeHash)) {
                    bc.setUsed(true);
                    bc.setUsedAt(Instant.now());
                    backupCodeRepository.save(bc);
                    return true;
                }
            }
        } catch (Exception e) {
            // fall through
        }
        return false;
    }

    private Device findOrCreateDevice(User user, LoginRequest request, HttpServletRequest httpRequest) {
        if (request.getDeviceUuid() != null && !request.getDeviceUuid().isBlank()) {
            var existing = deviceRepository.findByDeviceUuid(request.getDeviceUuid());
            if (existing.isPresent()) {
                // This browser installation is now signed in as this user, so reuse the row
                // instead of creating a new device on every login.
                Device dev = existing.get();
                dev.setUser(user);
                dev.setLastSeen(Instant.now());
                if (request.getBrowserInfo() != null) {
                    String browserName = request.getBrowserInfo().getBrowserName();
                    String os = request.getBrowserInfo().getOs();
                    dev.setBrowserName(browserName);
                    dev.setBrowserVersion(request.getBrowserInfo().getBrowserVersion());
                    dev.setOperatingSystem(os);
                    dev.setDeviceName((browserName != null ? browserName : "Unknown")
                            + " - " + (os != null ? os : "Unknown"));
                }
                return deviceRepository.save(dev);
            }
        }

        Device device = new Device();
        device.setUser(user);
        device.setDeviceUuid(request.getDeviceUuid() != null ? request.getDeviceUuid() : UUID.randomUUID().toString());
        device.setDeviceName("Login Device");
        if (request.getBrowserInfo() != null) {
            device.setBrowserName(request.getBrowserInfo().getBrowserName());
            device.setBrowserVersion(request.getBrowserInfo().getBrowserVersion());
            device.setOperatingSystem(request.getBrowserInfo().getOs());
        }
        device.setTrusted(request.isRememberDevice());
        return deviceRepository.save(device);
    }
}
