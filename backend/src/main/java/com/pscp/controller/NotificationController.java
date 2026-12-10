package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.entity.Notification;
import com.pscp.repository.NotificationRepository;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Notifications", description = "List, read, and manage user notifications")
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationRepository notificationRepository;
    private final UserSessionExtractor sessionExtractor;

    public NotificationController(NotificationRepository notificationRepository,
                                  UserSessionExtractor sessionExtractor) {
        this.notificationRepository = notificationRepository;
        this.sessionExtractor = sessionExtractor;
    }

    @GetMapping
    public ResponseEntity<?> listNotifications(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var notifications = notificationRepository.findByUserIdOrderByCreatedAtDesc(userOpt.get().getId());
        var list = notifications.stream().map(this::toMap).toList();

        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<?> markAsRead(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = notificationRepository.findById(id);
        if (opt.isEmpty() || !opt.get().getUser().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Notification not found."));
        }

        var notification = opt.get();
        notification.setRead(true);
        notificationRepository.save(notification);

        return ResponseEntity.ok(Map.of("success", true, "message", "Notification marked as read."));
    }

    @PostMapping("/read-all")
    public ResponseEntity<?> markAllAsRead(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var notifications = notificationRepository.findByUserIdAndReadFalse(userOpt.get().getId());
        notifications.forEach(n -> n.setRead(true));
        notificationRepository.saveAll(notifications);

        return ResponseEntity.ok(Map.of("success", true, "message", "All notifications marked as read."));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<?> getUnreadCount(HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        long count = notificationRepository.countByUserIdAndReadFalse(userOpt.get().getId());

        return ResponseEntity.ok(Map.of("success", true, "data", Map.of("count", count)));
    }

    private Map<String, Object> toMap(Notification n) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", n.getId().toString());
        map.put("type", n.getType());
        map.put("title", n.getTitle());
        map.put("body", n.getBody());
        map.put("isRead", n.isRead());
        map.put("createdAt", n.getCreatedAt().toString());
        return map;
    }
}