package com.pscp.controller;

import com.pscp.entity.PushSubscription;
import com.pscp.repository.PushSubscriptionRepository;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@Tag(name = "Push Notifications", description = "Web Push subscription management")
@RestController
@RequestMapping("/api/push")
public class PushController {

    private final PushSubscriptionRepository pushSubscriptionRepository;
    private final UserSessionExtractor sessionExtractor;

    @Value("${vybe.push.vapid-public-key:}")
    private String vapidPublicKey;

    public PushController(PushSubscriptionRepository pushSubscriptionRepository,
                          UserSessionExtractor sessionExtractor) {
        this.pushSubscriptionRepository = pushSubscriptionRepository;
        this.sessionExtractor = sessionExtractor;
    }

    @GetMapping("/vapid-public-key")
    public ResponseEntity<?> getVapidPublicKey() {
        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("publicKey", vapidPublicKey)));
    }

    @PostMapping("/subscribe")
    public ResponseEntity<?> subscribe(@RequestBody Map<String, String> body, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        String endpoint = body.get("endpoint");
        String p256dhKey = body.get("p256dhKey");
        String authKey = body.get("authKey");

        if (endpoint == null || p256dhKey == null || authKey == null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Missing required fields."));
        }

        var existing = pushSubscriptionRepository.findByEndpoint(endpoint);
        if (existing.isPresent()) {
            PushSubscription sub = existing.get();
            sub.setP256dhKey(p256dhKey);
            sub.setAuthKey(authKey);
            pushSubscriptionRepository.save(sub);
        } else {
            PushSubscription sub = new PushSubscription();
            sub.setUserId(userOpt.get().getId());
            sub.setEndpoint(endpoint);
            sub.setP256dhKey(p256dhKey);
            sub.setAuthKey(authKey);
            pushSubscriptionRepository.save(sub);
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Subscribed."));
    }

    @DeleteMapping("/subscribe/{id}")
    public ResponseEntity<?> unsubscribe(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = pushSubscriptionRepository.findById(id);
        if (opt.isEmpty() || !opt.get().getUserId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Subscription not found."));
        }

        pushSubscriptionRepository.delete(opt.get());
        return ResponseEntity.ok(Map.of("success", true, "message", "Unsubscribed."));
    }
}
