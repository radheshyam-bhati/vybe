package com.pscp.service;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Mints short-lived access tokens for the Vybe real-time media layer.
 *
 * <p>The media transport is an internal detail: the token format below is a
 * standard LiveKit-compatible access token (a JWT signed with the media
 * API secret), but callers of this service never see the platform — they only
 * receive {@code {url, token, room}} to hand to the in-app media client.
 * The API secret is held server-side only and never shipped to the browser.
 */
@Service
public class MediaTokenService {

    private static final Logger log = LoggerFactory.getLogger(MediaTokenService.class);

    private final String url;
    private final String apiKey;
    private final String apiSecret;

    public MediaTokenService(@Value("${vybe.media.url:}") String url,
                             @Value("${vybe.media.api-key:}") String apiKey,
                             @Value("${vybe.media.api-secret:}") String apiSecret) {
        this.url = url;
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
    }

    public boolean isConfigured() {
        return url != null && !url.isBlank()
                && apiKey != null && !apiKey.isBlank()
                && apiSecret != null && !apiSecret.isBlank();
    }

    /**
     * Mint a media access token for the given room.
     *
     * @param room              room name (scoped to a call or meeting)
     * @param identity          stable participant identity (user id)
     * @param name              display name shown to other participants
     * @param ttlSeconds        token lifetime
     * @param canPublishAudio   may publish audio tracks
     * @param canPublishVideo   may publish video tracks
     * @param canSubscribe      may receive other participants' tracks
     * @return the signed token, or null when the media layer is not configured
     */
    public String mintToken(String room, String identity, String name, long ttlSeconds,
                            boolean canPublishAudio, boolean canPublishVideo, boolean canSubscribe) {
        if (!isConfigured()) {
            log.warn("Media layer not configured (vybe.media.*) — refusing to mint token");
            return null;
        }
        try {
            Instant now = Instant.now();
            Map<String, Object> video = new LinkedHashMap<>();
            video.put("room", room);
            video.put("roomJoin", true);
            video.put("canPublish", true);
            video.put("canSubscribe", canSubscribe);
            video.put("canPublishData", true);
            video.put("canPublishSources", canPublishSourcesList(canPublishAudio, canPublishVideo));

            // LiveKit derives the participant identity from the JWT `sub` claim
            // (and the display name from `name`); `video.participantIdentity` is
            // not a server-recognized claim. Both participants must have unique
            // identities or the server rejects the second join as a duplicate.
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .issuer(apiKey)
                    .subject(identity)
                    .claim("name", name != null ? name : identity)
                    .issueTime(Date.from(now))
                    .notBeforeTime(Date.from(now))
                    .expirationTime(Date.from(now.plusSeconds(ttlSeconds)))
                    .claim("video", video)
                    .build();

            SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
            jwt.sign(new MACSigner(apiSecret));
            return jwt.serialize();
        } catch (Exception e) {
            log.error("Failed to mint media token: {}", e.getMessage());
            return null;
        }
    }

    private java.util.List<String> canPublishSourcesList(boolean audio, boolean video) {
        java.util.List<String> sources = new java.util.ArrayList<>();
        if (audio) sources.add("microphone");
        if (video) sources.add("camera");
        sources.add("screen_share");
        sources.add("screen_share_audio");
        return sources;
    }

    public String getUrl() { return url; }
}