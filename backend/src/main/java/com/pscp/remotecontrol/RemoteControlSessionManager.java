package com.pscp.remotecontrol;

import com.pscp.remotecontrol.RemoteControlState.EndReason;
import com.pscp.remotecontrol.RemoteControlState.Status;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Server-authoritative remote screen-control session manager.
 *
 * <p>Enforces:
 * - Request requires an active screen share owned by the host in this call.
 * - Max 1 pending request and 1 active controller per shareId.
 * - Requests expire after 30s; rate-limited to 3 requests/min per requester.
 * - Grants are bound to a specific shareId; restarting share invalidates grant.
 * - Grants expire after 30 minutes (max duration) unless re-consented.
 * - Bidirectional heartbeat every 2s; 3 missed beats (6s) ends control.
 */
@Service
public class RemoteControlSessionManager {

    public static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(30);
    public static final Duration MAX_GRANT_DURATION = Duration.ofMinutes(30);
    public static final Duration HEARTBEAT_TIMEOUT = Duration.ofSeconds(6); // 3 * 2s
    public static final int MAX_REQUESTS_PER_MINUTE = 3;

    public static class ActiveShare {
        public final String callId;
        public final String shareId;
        public final UUID hostId;
        public final Instant startedAt;

        public ActiveShare(String callId, String shareId, UUID hostId, Instant startedAt) {
            this.callId = callId;
            this.shareId = shareId;
            this.hostId = hostId;
            this.startedAt = startedAt;
        }
    }

    public static class ControlSession {
        public final String sessionId;
        public final String callId;
        public final String shareId;
        public final UUID hostId;
        public final UUID controllerId;
        public final String mode;
        public final String sessionKeyB64;
        public volatile Status status;
        public volatile EndReason endReason;
        public final Instant requestedAt;
        public final Instant requestExpiresAt;
        public volatile Instant grantedAt;
        public volatile Instant grantExpiresAt;
        public volatile Instant hostLastHeartbeat;
        public volatile Instant controllerLastHeartbeat;
        public volatile String latestCapabilityToken;

        public ControlSession(String sessionId,
                              String callId,
                              String shareId,
                              UUID hostId,
                              UUID controllerId,
                              String mode,
                              String sessionKeyB64,
                              Instant now) {
            this.sessionId = sessionId;
            this.callId = callId;
            this.shareId = shareId;
            this.hostId = hostId;
            this.controllerId = controllerId;
            this.mode = mode;
            this.sessionKeyB64 = sessionKeyB64;
            this.status = Status.REQUESTED;
            this.requestedAt = now;
            this.requestExpiresAt = now.plus(REQUEST_TIMEOUT);
        }
    }

    private final RemoteControlCapabilityService capabilityService;
    private final RemoteControlAuditService auditService;
    private final Clock clock;

    // callId -> ActiveShare
    private final Map<String, ActiveShare> activeShares = new ConcurrentHashMap<>();
    // sessionId -> ControlSession
    private final Map<String, ControlSession> sessions = new ConcurrentHashMap<>();
    // shareId -> active/pending sessionId
    private final Map<String, String> sessionByShare = new ConcurrentHashMap<>();
    // requesterId -> timestamps of recent requests (sliding 60s window)
    private final Map<UUID, Deque<Instant>> requestTimestamps = new ConcurrentHashMap<>();

    @Autowired
    public RemoteControlSessionManager(RemoteControlCapabilityService capabilityService,
                                       RemoteControlAuditService auditService) {
        this(capabilityService, auditService, Clock.systemUTC());
    }

    public RemoteControlSessionManager(RemoteControlCapabilityService capabilityService,
                                       RemoteControlAuditService auditService,
                                       Clock clock) {
        this.capabilityService = capabilityService;
        this.auditService = auditService;
        this.clock = clock;
    }

    public synchronized ActiveShare startShare(String callId, String shareId, UUID hostId, String ip) {
        Objects.requireNonNull(callId, "callId required");
        Objects.requireNonNull(shareId, "shareId required");
        Objects.requireNonNull(hostId, "hostId required");

        ActiveShare previous = activeShares.get(callId);
        if (previous != null && !previous.shareId.equals(shareId)) {
            endShareSessionIfActive(previous.shareId, EndReason.SHARE_RESTARTED, hostId.toString(), ip);
        }

        Instant now = clock.instant();
        ActiveShare share = new ActiveShare(callId, shareId, hostId, now);
        activeShares.put(callId, share);
        auditService.record("screen_share_started", callId, shareId, null, hostId.toString(), ip, "ok", null);
        return share;
    }

    public synchronized Optional<ControlSession> stopShare(String callId, String shareId, UUID actorId, String ip) {
        ActiveShare current = activeShares.get(callId);
        if (current == null) return Optional.empty();
        if (shareId != null && !current.shareId.equals(shareId)) return Optional.empty();
        if (!current.hostId.equals(actorId)) {
            throw new SecurityException("Only the host sharing the screen can stop this share.");
        }
        activeShares.remove(callId);
        auditService.record("screen_share_stopped", callId, current.shareId, null, actorId.toString(), ip, "ok", null);
        return endShareSessionIfActive(current.shareId, EndReason.SHARE_STOPPED, actorId.toString(), ip);
    }

    public synchronized ControlSession requestControl(String callId,
                                                       String shareId,
                                                       UUID requesterId,
                                                       String mode,
                                                       String ip) {
        Instant now = clock.instant();
        sweepExpired(now);

        ActiveShare share = activeShares.get(callId);
        if (share == null || !share.shareId.equals(shareId)) {
            auditService.record("control_requested", callId, shareId, null, requesterId.toString(), ip, "rejected", "no_active_share");
            throw new IllegalStateException("No active screen share matches this request.");
        }
        if (share.hostId.equals(requesterId)) {
            throw new IllegalArgumentException("Host cannot request remote control of their own screen.");
        }

        // Rate limit requests per user (max 3/min)
        Deque<Instant> times = requestTimestamps.computeIfAbsent(requesterId, k -> new ArrayDeque<>());
        Instant cutoff = now.minusSeconds(60);
        while (!times.isEmpty() && times.peekFirst().isBefore(cutoff)) {
            times.pollFirst();
        }
        if (times.size() >= MAX_REQUESTS_PER_MINUTE) {
            auditService.record("rate_limit_triggered", callId, shareId, null, requesterId.toString(), ip, "rejected", "request_spam");
            throw new IllegalStateException("Too many control requests. Please wait before requesting again.");
        }
        times.addLast(now);

        String existingSid = sessionByShare.get(shareId);
        if (existingSid != null) {
            ControlSession existing = sessions.get(existingSid);
            if (existing != null && (existing.status == Status.REQUESTED || existing.status == Status.GRANTED)) {
                auditService.record("control_requested", callId, shareId, existing.sessionId, requesterId.toString(), ip, "rejected", "session_busy");
                throw new IllegalStateException("A remote control request or session is already active for this share.");
            }
        }

        String sessionId = UUID.randomUUID().toString();
        String sessionKey = capabilityService.generateEphemeralSessionKeyB64();
        String safeMode = normalizeMode(mode);
        ControlSession session = new ControlSession(sessionId, callId, shareId, share.hostId, requesterId, safeMode, sessionKey, now);
        sessions.put(sessionId, session);
        sessionByShare.put(shareId, sessionId);

        auditService.record("control_requested", callId, shareId, sessionId, requesterId.toString(), ip, "pending", safeMode);
        return session;
    }

    public synchronized ControlSession respondToRequest(String sessionId,
                                                        UUID hostId,
                                                        boolean allow,
                                                        String shareId,
                                                        String ip) {
        Instant now = clock.instant();
        sweepExpired(now);

        ControlSession session = requireSession(sessionId);
        if (!session.hostId.equals(hostId)) {
            auditService.record("auth_failures", session.callId, session.shareId, sessionId, hostId.toString(), ip, "rejected", "not_host");
            throw new SecurityException("Only the screen-sharing host can respond to control requests.");
        }
        if (session.status != Status.REQUESTED) {
            throw new IllegalStateException("Control request is no longer pending (status=" + session.status + ").");
        }
        if (shareId != null && !session.shareId.equals(shareId)) {
            endSessionInternal(session, EndReason.SHARE_RESTARTED, hostId.toString(), ip);
            throw new IllegalStateException("Share has changed; consent invalidated.");
        }
        ActiveShare share = activeShares.get(session.callId);
        if (share == null || !share.shareId.equals(session.shareId)) {
            endSessionInternal(session, EndReason.SHARE_STOPPED, hostId.toString(), ip);
            throw new IllegalStateException("Screen share is no longer active.");
        }

        if (!allow) {
            endSessionInternal(session, EndReason.DENIED, hostId.toString(), ip);
            auditService.record("denied", session.callId, session.shareId, sessionId, hostId.toString(), ip, "denied", null);
            return session;
        }

        session.status = Status.GRANTED;
        session.grantedAt = now;
        session.grantExpiresAt = now.plus(MAX_GRANT_DURATION);
        session.hostLastHeartbeat = now;
        session.controllerLastHeartbeat = now;
        session.latestCapabilityToken = capabilityService.issueToken(
                session.callId, session.shareId, session.hostId, session.controllerId, sessionId, session.mode, now);

        auditService.record("approved", session.callId, session.shareId, sessionId, hostId.toString(), ip, "granted", session.mode);
        return session;
    }

    public synchronized Optional<String> refreshCapabilityToken(String sessionId, UUID actorId, String ip) {
        Instant now = clock.instant();
        sweepExpired(now);
        ControlSession session = requireSession(sessionId);
        if (session.status != Status.GRANTED) return Optional.empty();
        if (!session.hostId.equals(actorId) && !session.controllerId.equals(actorId)) {
            auditService.record("auth_failures", session.callId, session.shareId, sessionId, actorId.toString(), ip, "rejected", "not_participant");
            throw new SecurityException("Not part of this control session.");
        }
        String token = capabilityService.issueToken(
                session.callId, session.shareId, session.hostId, session.controllerId, sessionId, session.mode, now);
        session.latestCapabilityToken = token;
        return Optional.of(token);
    }

    public synchronized void recordHeartbeat(String sessionId, UUID actorId, String ip) {
        Instant now = clock.instant();
        ControlSession session = sessions.get(sessionId);
        if (session == null || session.status != Status.GRANTED) return;
        if (session.hostId.equals(actorId)) {
            session.hostLastHeartbeat = now;
        } else if (session.controllerId.equals(actorId)) {
            session.controllerLastHeartbeat = now;
        } else {
            auditService.record("auth_failures", session.callId, session.shareId, sessionId, actorId.toString(), ip, "rejected", "heartbeat_unknown_actor");
            throw new SecurityException("Unauthorized heartbeat.");
        }
    }

    public synchronized ControlSession assertCanSendControlEvent(String sessionId, UUID controllerId, String shareId, String ip) {
        Instant now = clock.instant();
        sweepExpired(now);
        ControlSession session = requireSession(sessionId);
        if (session.status != Status.GRANTED) {
            throw new IllegalStateException("Control session is not active (status=" + session.status + ").");
        }
        if (!session.controllerId.equals(controllerId)) {
            auditService.record("auth_failures", session.callId, session.shareId, sessionId, controllerId.toString(), ip, "rejected", "not_controller");
            throw new SecurityException("Only the active controller may send control events.");
        }
        if (shareId == null || !session.shareId.equals(shareId)) {
            throw new IllegalStateException("shareId mismatch.");
        }
        return session;
    }

    public synchronized ControlSession endSession(String sessionId, UUID actorId, EndReason reason, String ip) {
        ControlSession session = requireSession(sessionId);
        boolean isHost = session.hostId.equals(actorId);
        boolean isController = session.controllerId.equals(actorId);
        if (!isHost && !isController) {
            throw new SecurityException("Not authorized to end this control session.");
        }
        if (reason == EndReason.KILL_SWITCH) {
            auditService.record("kill_switch_used", session.callId, session.shareId, sessionId, actorId.toString(), ip, "ended", null);
        } else if (reason == EndReason.REVOKED_BY_HOST) {
            auditService.record("revoked", session.callId, session.shareId, sessionId, actorId.toString(), ip, "ended", null);
        } else if (reason == EndReason.RELEASED_BY_CONTROLLER) {
            auditService.record("released", session.callId, session.shareId, sessionId, actorId.toString(), ip, "ended", null);
        }
        endSessionInternal(session, reason, actorId.toString(), ip);
        return session;
    }

    public synchronized List<ControlSession> endSessionsForCall(String callId, EndReason reason, String actorId, String ip) {
        activeShares.remove(callId);
        List<ControlSession> ended = new ArrayList<>();
        for (ControlSession s : sessions.values()) {
            if (s.callId.equals(callId) && (s.status == Status.REQUESTED || s.status == Status.GRANTED)) {
                endSessionInternal(s, reason, actorId, ip);
                ended.add(s);
            }
        }
        return ended;
    }

    public synchronized List<ControlSession> handleParticipantDisconnected(UUID userId, String ip) {
        List<ControlSession> ended = new ArrayList<>();
        for (ControlSession s : sessions.values()) {
            if (s.status == Status.REQUESTED || s.status == Status.GRANTED) {
                if (s.hostId.equals(userId)) {
                    activeShares.remove(s.callId);
                    endSessionInternal(s, EndReason.HOST_LEFT, userId.toString(), ip);
                    ended.add(s);
                } else if (s.controllerId.equals(userId)) {
                    endSessionInternal(s, EndReason.CONTROLLER_LEFT, userId.toString(), ip);
                    ended.add(s);
                }
            }
        }
        return ended;
    }

    public synchronized List<ControlSession> sweepExpired(Instant now) {
        List<ControlSession> expired = new ArrayList<>();
        for (ControlSession s : sessions.values()) {
            if (s.status == Status.REQUESTED && now.isAfter(s.requestExpiresAt)) {
                endSessionInternal(s, EndReason.REQUEST_TIMEOUT, "system", null);
                auditService.record("timed_out", s.callId, s.shareId, s.sessionId, s.controllerId.toString(), null, "ended", "request_timeout");
                expired.add(s);
            } else if (s.status == Status.GRANTED) {
                if (s.grantExpiresAt != null && now.isAfter(s.grantExpiresAt)) {
                    endSessionInternal(s, EndReason.GRANT_EXPIRED, "system", null);
                    expired.add(s);
                } else if (isHeartbeatTimedOut(s, now)) {
                    endSessionInternal(s, EndReason.CONNECTION_LOST, "system", null);
                    expired.add(s);
                }
            }
        }
        return expired;
    }

    private boolean isHeartbeatTimedOut(ControlSession s, Instant now) {
        Instant hostDeadline = s.hostLastHeartbeat != null ? s.hostLastHeartbeat.plus(HEARTBEAT_TIMEOUT) : Instant.MAX;
        Instant ctrlDeadline = s.controllerLastHeartbeat != null ? s.controllerLastHeartbeat.plus(HEARTBEAT_TIMEOUT) : Instant.MAX;
        return now.isAfter(hostDeadline) || now.isAfter(ctrlDeadline);
    }

    private Optional<ControlSession> endShareSessionIfActive(String shareId, EndReason reason, String actorId, String ip) {
        String sid = sessionByShare.get(shareId);
        if (sid == null) return Optional.empty();
        ControlSession s = sessions.get(sid);
        if (s != null && (s.status == Status.REQUESTED || s.status == Status.GRANTED)) {
            endSessionInternal(s, reason, actorId, ip);
            return Optional.of(s);
        }
        return Optional.empty();
    }

    private void endSessionInternal(ControlSession session, EndReason reason, String actorId, String ip) {
        if (session.status == Status.ENDED) return;
        session.status = Status.ENDED;
        session.endReason = reason;
        sessionByShare.remove(session.shareId, session.sessionId);
        auditService.record("ended", session.callId, session.shareId, session.sessionId, actorId, ip, "ended", reason.code());
    }

    private ControlSession requireSession(String sessionId) {
        ControlSession s = sessions.get(sessionId);
        if (s == null) throw new NoSuchElementException("Remote control session not found.");
        return s;
    }

    private static String normalizeMode(String mode) {
        if (mode == null) return "mouse-only";
        return switch (mode) {
            case "full", "mouse-only", "annotate", "view-only" -> mode;
            default -> "mouse-only";
        };
    }

    public Optional<ControlSession> getSession(String sessionId) {
        return Optional.ofNullable(sessions.get(sessionId));
    }

    public Optional<ActiveShare> getActiveShare(String callId) {
        return Optional.ofNullable(activeShares.get(callId));
    }
}
