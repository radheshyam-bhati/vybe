package com.pscp.controller;

import com.pscp.dto.BackupCodeResponse;
import com.pscp.dto.MfaSetupResponse;
import com.pscp.dto.MfaVerifyRequest;
import com.pscp.entity.User;
import com.pscp.service.MfaService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Tag(name = "Multi-Factor Authentication", description = "TOTP-based MFA enrollment, verification, and backup codes")
@RestController
@RequestMapping("/api/auth/mfa")
public class MfaController {

    private final MfaService mfaService;
    private final UserSessionExtractor sessionExtractor;

    public MfaController(MfaService mfaService, UserSessionExtractor sessionExtractor) {
        this.mfaService = mfaService;
        this.sessionExtractor = sessionExtractor;
    }

    @Operation(summary = "Generate MFA setup (secret + QR code)")
    @PostMapping("/setup")
    public ResponseEntity<?> setup(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        if (user.isMfaEnabled()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "MFA is already enabled."));
        }

        var setup = mfaService.generateSetup(user);
        return ResponseEntity.ok(Map.of("success", true, "data",
                new MfaSetupResponse(setup.secret(), setup.qrCodeUri(), setup.qrCodeBase64())));
    }

    @Operation(summary = "Enable MFA by verifying a TOTP code")
    @PostMapping("/enable")
    public ResponseEntity<?> enable(@Valid @RequestBody MfaVerifyRequest request,
                                     HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        if (user.isMfaEnabled()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "MFA is already enabled."));
        }

        if (request.getSecret() == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Secret is required."));
        }

        boolean enabled = mfaService.enableMfa(user, request.getSecret(), request.getCode());
        if (!enabled) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid verification code."));
        }

        var backupCodes = mfaService.generateBackupCodes(user);
        return ResponseEntity.ok(Map.of("success", true, "message", "MFA enabled.",
                "data", new BackupCodeResponse(backupCodes, backupCodes.size())));
    }

    @Operation(summary = "Disable MFA")
    @PostMapping("/disable")
    public ResponseEntity<?> disable(HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        mfaService.disableMfa(user);
        return ResponseEntity.ok(Map.of("success", true, "message", "MFA disabled."));
    }

    @Operation(summary = "Get MFA status")
    @GetMapping("/status")
    public ResponseEntity<?> status(HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        long remainingCodes = mfaService.getRemainingBackupCodes(user.getId());
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of(
                "mfaEnabled", user.isMfaEnabled(),
                "remainingBackupCodes", remainingCodes)));
    }

    @Operation(summary = "Generate new backup codes (invalidates old ones)")
    @PostMapping("/backup-codes")
    public ResponseEntity<?> regenerateBackupCodes(HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        if (!user.isMfaEnabled()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "MFA is not enabled."));
        }

        var codes = mfaService.generateBackupCodes(user);
        return ResponseEntity.ok(Map.of("success", true, "data",
                new BackupCodeResponse(codes, codes.size())));
    }

    @Operation(summary = "Verify a TOTP code (for testing/reauthentication)")
    @PostMapping("/verify")
    public ResponseEntity<?> verify(@Valid @RequestBody MfaVerifyRequest request,
                                     HttpServletRequest httpRequest) {
        var userOpt = sessionExtractor.extractUser(httpRequest);
        if (userOpt.isEmpty()) return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));

        User user = userOpt.get();
        if (!user.isMfaEnabled()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "MFA is not enabled."));
        }

        boolean valid = mfaService.verifyCode(user, request.getCode());
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("valid", valid)));
    }
}
