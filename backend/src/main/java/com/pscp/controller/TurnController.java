package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.*;

@Tag(name = "TURN", description = "TURN server configuration for WebRTC")
@RestController
@RequestMapping("/api/turn")
public class TurnController {

    @Value("${vybe.turn.url:}")
    private String turnUrl;

    @Value("${vybe.turn.username:}")
    private String turnUsername;

    @Value("${vybe.turn.credential:}")
    private String turnCredential;

    @GetMapping("/config")
    public ResponseEntity<Map<String, Object>> getTurnConfig() {
        List<Map<String, Object>> iceServers = new ArrayList<>();

        iceServers.add(Map.of(
            "urls", new String[]{"stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"}
        ));

        if (turnUrl != null && !turnUrl.isBlank()) {
            String[] urls = Arrays.stream(turnUrl.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .toArray(String[]::new);
            if (urls.length > 0) {
                Map<String, Object> turnServer = new LinkedHashMap<>();
                turnServer.put("urls", urls);
                turnServer.put("username", turnUsername);
                turnServer.put("credential", turnCredential);
                iceServers.add(turnServer);
            }
        }

        return ResponseEntity.ok(Map.of("iceServers", iceServers));
    }
}
