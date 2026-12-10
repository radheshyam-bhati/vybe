package com.pscp.controller;

import com.pscp.entity.User;
import com.pscp.service.PushNotificationService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/push/notification")
public class PushNotificationController {

    private final PushNotificationService pushService;
    private final UserSessionExtractor sessionExtractor;

    public PushNotificationController(PushNotificationService pushService,
                                      UserSessionExtractor sessionExtractor) {
        this.pushService = pushService;
        this.sessionExtractor = sessionExtractor;
    }

    /**
     * Get VAPID public key for client subscription
     */
    @GetMapping("/vapid-key")
    public ResponseEntity<?> getVapidKey() {
        if (!pushService.isConfigured()) {
            return ResponseEntity.status(503).body(Map.of(
                    "success", false,
                    "message", "Push notifications not configured"
            ));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "publicKey", pushService.getPublicKey()
        ));
    }

    /**
     * Subscribe to push notifications
     */
    @PostMapping("/subscribe")
    public ResponseEntity<?> subscribe(@RequestBody Map<String, Object> body,
                                        HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", "Not authenticated"
            ));
        }
        User user = userOpt.get();

        @SuppressWarnings("unchecked")
        Map<String, Object> subscriptionMap = (Map<String, Object>) body.get("subscription");
        if (subscriptionMap == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Subscription object required"
            ));
        }

        String endpoint = (String) subscriptionMap.get("endpoint");
        @SuppressWarnings("unchecked")
        Map<String, String> keys = (Map<String, String>) subscriptionMap.get("keys");
        String p256dh = keys != null ? keys.get("p256dh") : null;
        String auth = keys != null ? keys.get("auth") : null;

        if (endpoint == null || p256dh == null || auth == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Invalid subscription format"
            ));
        }

        PushNotificationService.PushSubscription subscription =
                new PushNotificationService.PushSubscription(endpoint, p256dh, auth);
        pushService.subscribe(user.getId().toString(), subscription);

        return ResponseEntity.ok(Map.of("success", true));
    }

    /**
     * Unsubscribe from push notifications
     */
    @PostMapping("/unsubscribe")
    public ResponseEntity<?> unsubscribe(@RequestBody Map<String, String> body,
                                          HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", "Not authenticated"
            ));
        }

        String endpoint = body.get("endpoint");
        if (endpoint == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Endpoint required"
            ));
        }

        pushService.unsubscribe(endpoint);
        return ResponseEntity.ok(Map.of("success", true));
    }

    /**
     * Test push notification (development only)
     */
    @PostMapping("/test")
    public ResponseEntity<?> testPush(@RequestBody Map<String, Object> body,
                                       HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", "Not authenticated"
            ));
        }
        User user = userOpt.get();

        PushNotificationService.NotificationPayload payload = new PushNotificationService.NotificationPayload();
        payload.setTitle((String) body.getOrDefault("title", "Test Notification"));
        payload.setBody((String) body.getOrDefault("body", "This is a test push notification"));
        payload.setTag((String) body.getOrDefault("tag", "test"));
        payload.setData(Map.of("test", true, "timestamp", System.currentTimeMillis()));

        pushService.sendNotification(user.getId().toString(), payload);

        return ResponseEntity.ok(Map.of("success", true, "message", "Test notification sent"));
    }
}