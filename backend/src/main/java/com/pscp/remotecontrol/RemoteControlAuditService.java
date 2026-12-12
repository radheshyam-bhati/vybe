package com.pscp.remotecontrol;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Append-only, SHA-256 hash-chained tamper-evident audit logger for remote screen control.
 * Logs metadata only (never keystroke contents or screen pixels).
 *
 * <p>Retention guidance: retain security audit entries for >= 90 days in immutable/WORM
 * storage; readable only by security/compliance admins (never exposed to call participants).
 */
@Service
public class RemoteControlAuditService {

    private static final Logger log = LoggerFactory.getLogger("REMOTE_CONTROL_AUDIT");
    private static final int MAX_IN_MEMORY_ENTRIES = 5000;

    public record AuditEntry(
            long seq,
            Instant timestamp,
            String eventType,
            String callId,
            String shareId,
            String sessionId,
            String actorId,
            String deviceOrIp,
            String outcome,
            String detail,
            String prevHash,
            String hash
    ) {}

    private final List<AuditEntry> chain = new CopyOnWriteArrayList<>();
    private final Map<String, Map<String, Long>> aggregatedRejects = new ConcurrentHashMap<>();
    private String lastHash = "GENESIS";
    private long seqCounter = 0;

    public synchronized AuditEntry record(String eventType,
                                          String callId,
                                          String shareId,
                                          String sessionId,
                                          String actorId,
                                          String deviceOrIp,
                                          String outcome,
                                          String detail) {
        Instant now = Instant.now();
        long seq = ++seqCounter;
        String canonical = String.join("|",
                String.valueOf(seq),
                now.toString(),
                nullSafe(eventType),
                nullSafe(callId),
                nullSafe(shareId),
                nullSafe(sessionId),
                nullSafe(actorId),
                nullSafe(deviceOrIp),
                nullSafe(outcome),
                nullSafe(detail),
                lastHash
        );
        String hash = sha256Hex(canonical);
        AuditEntry entry = new AuditEntry(
                seq, now, eventType, callId, shareId, sessionId,
                actorId, deviceOrIp, outcome, detail, lastHash, hash
        );
        lastHash = hash;
        if (chain.size() >= MAX_IN_MEMORY_ENTRIES) {
            chain.remove(0);
        }
        chain.add(entry);
        log.info("AUDIT seq={} event={} call={} share={} session={} actor={} outcome={} hash={}",
                seq, eventType, callId, shareId, sessionId, actorId, outcome, hash);
        return entry;
    }

    public void recordRejectedEventCount(String sessionId, String reason, long count) {
        if (sessionId == null || reason == null || count <= 0) return;
        aggregatedRejects
                .computeIfAbsent(sessionId, k -> new ConcurrentHashMap<>())
                .merge(reason, count, (a, b) -> (a == null ? 0L : a) + (b == null ? 0L : b));
        record("rejected_event", null, null, sessionId, null, null, "rejected",
                reason + ":" + count);
    }

    public List<AuditEntry> getEntries() {
        return List.copyOf(chain);
    }

    public synchronized boolean verifyChain() {
        if (chain.isEmpty()) return true;
        String expectedPrev = chain.get(0).prevHash();
        for (AuditEntry e : chain) {
            if (!e.prevHash().equals(expectedPrev)) return false;
            String canonical = String.join("|",
                    String.valueOf(e.seq()),
                    e.timestamp().toString(),
                    nullSafe(e.eventType()),
                    nullSafe(e.callId()),
                    nullSafe(e.shareId()),
                    nullSafe(e.sessionId()),
                    nullSafe(e.actorId()),
                    nullSafe(e.deviceOrIp()),
                    nullSafe(e.outcome()),
                    nullSafe(e.detail()),
                    e.prevHash()
            );
            String computed = sha256Hex(canonical);
            if (!computed.equals(e.hash())) return false;
            expectedPrev = e.hash();
        }
        return true;
    }

    private static String nullSafe(String s) {
        return s == null ? "" : s;
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
