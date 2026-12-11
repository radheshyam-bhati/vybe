package com.pscp.service;

import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class MediaTokenServiceTest {

    @Test
    @SuppressWarnings("unchecked")
    void mintToken_includesScreenShareAndScreenShareAudioPermissions() throws Exception {
        MediaTokenService service = new MediaTokenService(
                "wss://media.example.com",
                "devkey",
                "0123456789abcdef0123456789abcdef0123456789abcdef"
        );

        String token = service.mintToken("meeting-123", "user-1", "Alice", 3600, true, true, true);
        assertThat(token).isNotBlank();

        SignedJWT jwt = SignedJWT.parse(token);
        Map<String, Object> video = (Map<String, Object>) jwt.getJWTClaimsSet().getClaim("video");
        List<String> sources = (List<String>) video.get("canPublishSources");

        assertThat(sources).contains("microphone", "camera", "screen_share", "screen_share_audio");
    }
}
