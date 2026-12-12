package com.pscp.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pscp.service.RedisRateLimitService;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/stt")
public class SttController {

    private static final Logger log = LoggerFactory.getLogger(SttController.class);

    private final UserSessionExtractor sessionExtractor;
    private final RedisRateLimitService rateLimitService;
    private final RestClient groqClient;
    private final ObjectMapper mapper = new ObjectMapper();

    private final String groqApiKey;

    public SttController(UserSessionExtractor sessionExtractor,
                         RedisRateLimitService rateLimitService,
                         @Value("${groq.api.key:}") String groqApiKey,
                         @Value("${groq.api.url:https://api.groq.com/openai/v1}") String groqApiUrl) {
        this.sessionExtractor = sessionExtractor;
        this.rateLimitService = rateLimitService;
        this.groqApiKey = groqApiKey;
        
        this.groqClient = RestClient.builder()
                .baseUrl(groqApiUrl)
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.MULTIPART_FORM_DATA_VALUE)
                .requestFactory(new org.springframework.http.client.SimpleClientHttpRequestFactory())
                .build();
    }

    /**
     * Transcribe audio via Groq Whisper (server-side proxy)
     * Rate limited per user and per room to stay within Groq free tier:
     * - 20 RPM, 2000 req/day, min 10s billable per request
     */
    @PostMapping("/transcribe")
    public ResponseEntity<?> transcribe(@RequestParam("file") MultipartFile file,
                                         @RequestParam(value = "model", defaultValue = "whisper-large-v3-turbo") String model,
                                         @RequestParam(value = "response_format", defaultValue = "verbose_json") String responseFormat,
                                         @RequestParam(value = "roomId", required = false) String roomId,
                                         HttpServletRequest request) {
        
        // Authenticate user (optional for guests)
        var userOpt = sessionExtractor.extractUser(request);
        UUID userId = userOpt.map(u -> u.getId()).orElse(null);
        
        // Rate limiting: per user (10 RPM) and per room (20 RPM)
        String userKey = userId != null ? "stt:user:" + userId : "stt:anon:" + request.getRemoteAddr();
        String roomKey = roomId != null ? "stt:room:" + roomId : null;
        
        if (!rateLimitService.tryAcquire(userKey, 10, 60_000)) { // 10 per minute
            return ResponseEntity.status(429)
                    .header("Retry-After", "60")
                    .body(Map.of("success", false, "message", "Rate limit exceeded. Please wait before sending more audio."));
        }
        
        if (roomKey != null && !rateLimitService.tryAcquire(roomKey, 20, 60_000)) { // 20 per minute per room
            return ResponseEntity.status(429)
                    .header("Retry-After", "60")
                    .body(Map.of("success", false, "message", "Room rate limit exceeded."));
        }

        // Validate file
        if (file.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "No audio file provided."));
        }

        String contentType = file.getContentType();
        if (contentType == null || !contentType.startsWith("audio/")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Invalid file type. Audio required."));
        }

        // Check file size (Groq limit: 25 MB)
        if (file.getSize() > 25 * 1024 * 1024) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "File too large. Maximum 25 MB."));
        }

        // Check Groq API key configured
        if (groqApiKey == null || groqApiKey.isBlank()) {
            log.error("Groq API key not configured");
            return ResponseEntity.status(503)
                    .body(Map.of("success", false, "message", "Transcription service not configured."));
        }

        try {
            // Forward to Groq Whisper API
            MultiValueMap<String, Object> formData = new LinkedMultiValueMap<>();
            formData.add("file", new org.springframework.core.io.ByteArrayResource(file.getBytes()) {
                @Override
                public String getFilename() {
                    return file.getOriginalFilename();
                }
            });
            formData.add("model", model);
            formData.add("response_format", responseFormat);
            formData.add("timestamp_granularities[]", "segment");

            HttpHeaders headers = new HttpHeaders();
            headers.setBearerAuth(groqApiKey);

            HttpEntity<MultiValueMap<String, Object>> entity = new HttpEntity<>(formData, headers);

            ResponseEntity<String> response = groqClient.post()
                    .uri("/audio/transcriptions")
                    .headers(h -> h.addAll(entity.getHeaders()))
                    .body(entity.getBody())
                    .retrieve()
                    .toEntity(String.class);

            if (!response.getStatusCode().is2xxSuccessful()) {
                log.error("Groq API error: {} - {}", response.getStatusCode(), response.getBody());
                
                // Handle rate limit from Groq
                if (response.getStatusCode() == HttpStatus.TOO_MANY_REQUESTS) {
                    String retryAfter = response.getHeaders().getFirst("Retry-After");
                    return ResponseEntity.status(429)
                            .header("Retry-After", retryAfter != null ? retryAfter : "60")
                            .body(Map.of("success", false, "message", "Transcription service busy. Please try again."));
                }
                
                return ResponseEntity.status(502)
                        .body(Map.of("success", false, "message", "Transcription service error."));
            }

            // Parse and return Groq response
            String body = response.getBody();
            Map<String, Object> result = mapper.readValue(
                    body, new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
            
            log.debug("Transcription successful for user: {}", userId);
            return ResponseEntity.ok(result);

        } catch (IOException e) {
            log.error("Transcription failed: {}", e.getMessage());
            return ResponseEntity.status(500)
                    .body(Map.of("success", false, "message", "Transcription processing failed."));
        } catch (Exception e) {
            log.error("Unexpected error: {}", e.getMessage());
            return ResponseEntity.status(500)
                    .body(Map.of("success", false, "message", "Internal server error."));
        }
    }
}