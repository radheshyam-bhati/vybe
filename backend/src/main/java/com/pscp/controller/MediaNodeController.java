package com.pscp.controller;

import com.pscp.entity.User;
import com.pscp.service.GeoRoutingService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/media-nodes")
public class MediaNodeController {

    private final GeoRoutingService geoRoutingService;
    private final UserSessionExtractor sessionExtractor;

    public MediaNodeController(GeoRoutingService geoRoutingService,
                                UserSessionExtractor sessionExtractor) {
        this.geoRoutingService = geoRoutingService;
        this.sessionExtractor = sessionExtractor;
    }

    /**
     * Get optimal media node for a call with another user
     */
    @GetMapping("/optimal")
    public ResponseEntity<?> getOptimalNode(@RequestParam String peerCountry,
                                             HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", "Not authenticated"
            ));
        }

        // TODO: Use user's actual country from profile or IP geolocation
        // For now, default to US region
        String userCountry = "US";

        var node = geoRoutingService.selectOptimalNode(userCountry, peerCountry);

        if (node == null) {
            return ResponseEntity.status(503).body(Map.of(
                    "success", false,
                    "message", "No media nodes available"
            ));
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of(
                        "region", node.region(),
                        "httpsUrl", node.httpsUrl(),
                        "wssUrl", node.wssUrl(),
                        "regionCode", node.regionCode()
                )
        ));
    }

    /**
     * Get optimal media node for a group call
     */
    @PostMapping("/optimal-group")
    public ResponseEntity<?> getOptimalNodeForGroup(@RequestBody Map<String, List<String>> body,
                                                     HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of(
                    "success", false,
                    "message", "Not authenticated"
            ));
        }

        List<String> participantCountries = body.get("countries");
        if (participantCountries == null || participantCountries.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Countries list required"
            ));
        }

        var node = geoRoutingService.selectOptimalNodeForGroup(participantCountries);

        if (node == null) {
            return ResponseEntity.status(503).body(Map.of(
                    "success", false,
                    "message", "No media nodes available"
            ));
        }

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", Map.of(
                        "region", node.region(),
                        "httpsUrl", node.httpsUrl(),
                        "wssUrl", node.wssUrl(),
                        "regionCode", node.regionCode()
                )
        ));
    }

    /**
     * List all available media nodes
     */
    @GetMapping
    public ResponseEntity<?> listNodes() {
        List<GeoRoutingService.MediaNode> nodes = geoRoutingService.getAllNodes();

        return ResponseEntity.ok(Map.of(
                "success", true,
                "data", nodes.stream().map(node -> Map.of(
                        "region", node.region(),
                        "httpsUrl", node.httpsUrl(),
                        "wssUrl", node.wssUrl(),
                        "regionCode", node.regionCode(),
                        "countries", node.countries()
                )).toList()
        ));
    }
}