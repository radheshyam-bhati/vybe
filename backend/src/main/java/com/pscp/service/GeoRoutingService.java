package com.pscp.service;

import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Geo-routing Service for Multi-region LiveKit Deployment
 * Selects optimal media node based on user locations
 */
@Service
public class GeoRoutingService {

    private final List<MediaNode> mediaNodes;

    public record MediaNode(
            String region,
            String httpsUrl,
            String wssUrl,
            String regionCode,
            Set<String> countries
    ) {}

    public GeoRoutingService() {
        // Default single region (iad)
        this.mediaNodes = List.of(
                new MediaNode("us-east", "https://media-us.vybe.app", "wss://media-us.vybe.app", "us-east",
                        Set.of("US", "CA", "MX", "BR", "AR")),
                new MediaNode("eu-west", "https://media-eu.vybe.app", "wss://media-eu.vybe.app", "eu-west",
                        Set.of("DE", "FR", "GB", "NL", "PL", "IT", "ES", "SE", "NO", "FI", "DK", "AT", "CH", "BE", "IE", "PT")),
                new MediaNode("ap-south", "https://media-ap.vybe.app", "wss://media-ap.vybe.app", "ap-south",
                        Set.of("SG", "IN", "JP", "AU", "KR", "HK", "TW", "MY", "TH", "VN", "ID", "PH")),
                new MediaNode("sa-east", "https://media-sa.vybe.app", "wss://media-sa.vybe.app", "sa-east",
                        Set.of("BR", "AR", "CL", "CO", "PE", "UY", "PY", "BO", "EC"))
        );
    }

    public MediaNode selectOptimalNode(String userCountryCode, String peerCountryCode) {
        if (mediaNodes.isEmpty()) {
            throw new IllegalStateException("No media nodes configured");
        }

        // For 1:1 calls, pick midpoint region
        // For group calls, pick region minimizing sum of latencies
        return mediaNodes.stream()
                .min(Comparator.comparingDouble(node ->
                        estimateLatency(node.regionCode(), userCountryCode) +
                        estimateLatency(node.regionCode(), peerCountryCode)
                ))
                .orElse(mediaNodes.get(0));
    }

    public MediaNode selectOptimalNodeForGroup(List<String> participantCountries) {
        if (mediaNodes.isEmpty()) {
            throw new IllegalStateException("No media nodes configured");
        }
        if (participantCountries == null || participantCountries.isEmpty()) {
            return mediaNodes.get(0);
        }
        return mediaNodes.stream()
                .min(Comparator.comparingDouble(node -> participantCountries.stream()
                        .mapToDouble(country -> estimateLatency(node.regionCode(), country))
                        .average()
                        .orElse(500)))
                .orElse(mediaNodes.get(0));
    }

    public MediaNode getNode(String regionCode) {
        return mediaNodes.stream()
                .filter(n -> n.regionCode().equals(regionCode))
                .findFirst()
                .orElse(mediaNodes.get(0));
    }

    public List<MediaNode> getAllNodes() {
        return List.copyOf(mediaNodes);
    }

    private double estimateLatency(String fromRegion, String toCountry) {
        if (fromRegion == null || toCountry == null) return 500;

        // Same region = low latency
        if (fromRegion.contains(toCountry.substring(0, 2).toLowerCase())) return 20;

        // Continent-based estimates (ms)
        String fromContinent = getContinent(fromRegion);
        String toContinent = getContinentForCountry(toCountry);

        if (fromContinent.equals(toContinent)) return 80;

        return switch (fromContinent + "-" + toContinent) {
            case "na-eu", "eu-na" -> 100;
            case "na-ap", "ap-na" -> 180;
            case "eu-ap", "ap-eu" -> 160;
            case "na-sa", "sa-na" -> 120;
            case "eu-sa", "sa-eu" -> 140;
            case "ap-sa", "sa-ap" -> 220;
            default -> 200;
        };
    }

    private String getContinent(String region) {
        return switch (region) {
            case "us-east", "us-west", "ca-central", "sa-east" -> "na";
            case "eu-west", "eu-central", "eu-north" -> "eu";
            case "ap-south", "ap-northeast", "ap-southeast" -> "ap";
            case "af-south" -> "af";
            case "me-central" -> "me";
            default -> "unknown";
        };
    }

    private String getContinentForCountry(String countryCode) {
        return switch (countryCode.toUpperCase()) {
            case "US", "CA", "MX", "BR", "AR", "CL", "CO", "PE", "UY", "PY", "BO", "EC", "VE", "GF", "SR", "GY" -> "na";
            case "GB", "DE", "FR", "NL", "IT", "ES", "PL", "SE", "NO", "FI", "DK", "AT", "CH", "BE", "IE", "PT", "CZ", "HU", "RO", "BG", "HR", "SI", "SK", "LT", "LV", "EE", "GR", "CY", "MT", "LU", "IS" -> "eu";
            case "CN", "JP", "KR", "IN", "SG", "AU", "NZ", "HK", "TW", "MY", "TH", "VN", "ID", "PH", "PK", "BD", "LK", "MM", "KH", "LA", "MN", "NP" -> "ap";
            case "ZA", "NG", "KE", "EG", "MA", "GH", "TZ", "UG", "ET", "DZ", "TN", "LY", "SD", "SS", "CF", "CM", "GA", "CG", "CD", "AO", "ZW", "ZM", "MW", "MZ", "BW", "NA", "SZ", "LS", "KM", "SC", "MU", "RE", "YT" -> "af";
            case "AE", "SA", "IL", "TR", "IR", "IQ", "JO", "LB", "SY", "YE", "OM", "QA", "KW", "BH", "PS" -> "me";
            default -> "unknown";
        };
    }
}