package com.pscp.controller;

import com.pscp.service.InvitationService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

@Tag(name = "Invitations", description = "Invite unregistered people to Vybe via email")
@RestController
@RequestMapping("/api/invitations")
public class InvitationController {

    private final InvitationService invitationService;
    private final UserSessionExtractor sessionExtractor;

    public InvitationController(InvitationService invitationService,
                                UserSessionExtractor sessionExtractor) {
        this.invitationService = invitationService;
        this.sessionExtractor = sessionExtractor;
    }

    @PostMapping
    public ResponseEntity<?> invite(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String email = body.get("email");
        if (email == null || email.isBlank() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "A valid email address is required."));
        }

        try {
            Map<String, Object> result = invitationService.inviteOrLookup(
                    userOpt.get(), email, body.get("message"));
            return ResponseEntity.ok(Map.of("success", true, "data", result));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping
    public ResponseEntity<?> list(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        return ResponseEntity.ok(Map.of("success", true, "data", invitationService.listForInviter(userOpt.get().getId())));
    }

    @PostMapping("/{id}/resend")
    public ResponseEntity<?> resend(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data", invitationService.resend(id, userOpt.get())));
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", e.getMessage()));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<?> cancel(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        try {
            invitationService.cancel(id, userOpt.get());
            return ResponseEntity.ok(Map.of("success", true, "message", "Invitation cancelled."));
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", e.getMessage()));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable UUID id, HttpServletRequest request) {
        return cancel(id, request);
    }

    @PostMapping("/link")
    public ResponseEntity<?> createLink(@RequestBody(required = false) Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        try {
            String msg = body != null ? body.get("message") : null;
            return ResponseEntity.ok(Map.of("success", true, "data", invitationService.createDirectInviteLink(userOpt.get(), msg)));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(409).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/link/redeem")
    public ResponseEntity<?> redeemLink(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data", invitationService.redeemLinkForUser(body.get("token"), userOpt.get())));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/validate")
    public ResponseEntity<?> validate(@RequestParam String token) {
        return invitationService.validateToken(token)
                .<ResponseEntity<?>>map(data -> ResponseEntity.ok(Map.of("success", true, "data", data)))
                .orElseGet(() -> ResponseEntity.status(404).body(Map.of("success", false, "message", "Invitation is invalid or expired.")));
    }
}
