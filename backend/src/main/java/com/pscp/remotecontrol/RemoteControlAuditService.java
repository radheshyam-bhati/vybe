package com.pscp.remotecontrol;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Append-only, SHA-256 hash-chained tamper-evident audit logger for remote screen control.
 * Persists entries to PostgreSQL (`remote_control_audit_logs`) so audit trails survive
 * server restarts, with automatic in-memory fallback for standalone unit tests.
 *
 * <p>Logs metadata only (never keystroke contents or screen pixels).
 * Retention guidance: retain security audit entries for >= 90 days; readable only by
 * security/compliance admins.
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

    private final RemoteControlAuditLogRepository repository;
    private final List<AuditEntry> chain = new CopyOnWriteArrayList<>();
    private final Map<String, Map<String, Long>> aggregatedRejects = new ConcurrentHashMap<>();
    private String lastHash = "GENESIS";
    private long seqCounter = 0;
    private boolean initializedFromDb = false;

    public RemoteControlAuditService() {
        this.repository = null;
    }

    @Autowired
    public RemoteControlAuditService(ObjectProvider<RemoteControlAuditLogRepository> repositoryProvider) {
        this.repository = repositoryProvider != null ? repositoryProvider.getIfAvailable() : null;
    }

    private void ensureChainHeadLoaded() {
        if (initializedFromDb || repository == null) return;
        initializedFromDb = true;
        try {
            repository.findTopByOrderBySeqDesc().ifPresent(latest -> {
                this.seqCounter = latest.getSeq();
                this.lastHash = latest.getHash();
            });
        } catch (Exception e) {
            log.warn("Could not load remote-control audit chain head from DB: {}", e.getMessage());
        }
    }

    public synchronized AuditEntry record(String eventType,
                                          String callId,
                                          String shareId,
                                          String sessionId,
                                          String actorId,
                                          String deviceOrIp,
                                          String outcome,
                                          String detail) {
        ensureChainHeadLoaded();
        // Truncate to microseconds so PostgreSQL TIMESTAMPTZ roundtrips preserve exact hash canonicalization
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        long seq = ++seqCounter;
        String canonical = canonicalize(seq, now, eventType, callId, shareId, sessionId, actorId, deviceOrIp, outcome, detail, lastHash);
        String hash = sha256Hex(canonical);
        AuditEntry entry = new AuditEntry(
                seq, now, eventType, callId, shareId, sessionId,
                actorId, deviceOrIp, outcome, detail, lastHash, hash
        );
        lastHash = hash;

        if (repository != null) {
            try {
                RemoteControlAuditLog row = new RemoteControlAuditLog();
                row.setSeq(seq);
                row.setTimestamp(now);
                row.setEventType(eventType);
                row.setCallId(callId);
                row.setShareId(shareId);
                row.setSessionId(sessionId);
                row.setActorId(actorId);
                row.setDeviceOrIp(deviceOrIp);
                row.setOutcome(outcome);
                row.setDetail(detail);
                row.setPrevHash(entry.prevHash());
                row.setHash(hash);
                repository.save(row);
            } catch (Exception e) {
                log.error("Failed to persist remote-control audit entry seq={}: {}", seq, e.getMessage());
            }
        }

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
        if (repository != null) {
            return repository.findAllByOrderBySeqAsc().stream()
                    .map(r -> new AuditEntry(
                            r.getSeq(),
                            r.getTimestamp().truncatedTo(ChronoUnit.MICROS),
                            r.getEventType(),
                            r.getCallId(),
                            r.getShareId(),
                            r.getSessionId(),
                            r.getActorId(),
                            r.getDeviceOrIp(),
                            r.getOutcome(),
                            r.getDetail(),
                            r.getPrevHash(),
                            r.getHash()
                    ))
                    .toList();
        }
        return List.copyOf(chain);
    }

    public synchronized boolean verifyChain() {
        List<AuditEntry> entries = getEntries();
        if (entries.isEmpty()) return true;
        String expectedPrev = entries.get(0).prevHash();
        for (AuditEntry e : entries) {
            if (!e.prevHash().equals(expectedPrev)) return false;
            String canonical = canonicalize(
                    e.seq(), e.timestamp(), e.eventType(), e.callId(), e.shareId(),
                    e.sessionId(), e.actorId(), e.deviceOrIp(), e.outcome(), e.detail(), e.prevHash()
            );
            String computed = sha256Hex(canonical);
            if (!computed.equals(e.hash())) return false;
            expectedPrev = e.hash();
        }
        return true;
    }

    private static String canonicalize(long seq,
                                       Instant timestamp,
                                       String eventType,
                                       String callId,
                                       String shareId,
                                       String sessionId,
                                       String actorId,
                                       String deviceOrIp,
                                       String outcome,
                                       String detail,
                                       String prevHash) {
        return String.join("|",
                String.valueOf(seq),
                timestamp.truncatedTo(ChronoUnit.MICROS).toString(),
                nullSafe(eventType),
                nullSafe(callId),
                nullSafe(shareId),
                nullSafe(sessionId),
                nullSafe(actorId),
                nullSafe(deviceOrIp),
                nullSafe(outcome),
                nullSafe(detail),
                prevHash
        );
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
