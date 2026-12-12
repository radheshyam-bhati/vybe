package com.pscp.remotecontrol;

import com.pscp.remotecontrol.RemoteControlState.EndReason;
import com.pscp.remotecontrol.RemoteControlState.Status;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.*;

class RemoteControlSessionManagerTest {

    static class MutableClock extends Clock {
        final AtomicReference<Instant> current = new AtomicReference<>(Instant.parse("2026-12-12T10:00:00Z"));
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return current.get(); }
        void advanceSeconds(long s) { current.updateAndGet(t -> t.plusSeconds(s)); }
    }

    private final UUID hostId = UUID.randomUUID();
    private final UUID ctrlId = UUID.randomUUID();
    private final UUID intruderId = UUID.randomUUID();

    @Test
    void requestWithoutActiveShare_isRejected() {
        var clock = new MutableClock();
        var cap = new RemoteControlCapabilityService("test-secret-key-for-remote-control-0123456789");
        var audit = new RemoteControlAuditService();
        var mgr = new RemoteControlSessionManager(cap, audit, clock);

        assertThatThrownBy(() -> mgr.requestControl("call-1", "share-1", ctrlId, "mouse-only", "127.0.0.1"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(audit.verifyChain()).isTrue();
    }

    @Test
    void requestGrantTokenAndShareRestart_invalidatesStaleGrant() {
        var clock = new MutableClock();
        var cap = new RemoteControlCapabilityService("test-secret-key-for-remote-control-0123456789");
        var audit = new RemoteControlAuditService();
        var mgr = new RemoteControlSessionManager(cap, audit, clock);

        mgr.startShare("call-1", "share-1", hostId, "127.0.0.1");
        var req = mgr.requestControl("call-1", "share-1", ctrlId, "mouse-only", "127.0.0.1");
        assertThat(req.status).isEqualTo(Status.REQUESTED);

        // Unauthorized intruder cannot approve
        assertThatThrownBy(() -> mgr.respondToRequest(req.sessionId, intruderId, true, "share-1", "127.0.0.1"))
                .isInstanceOf(SecurityException.class);

        var granted = mgr.respondToRequest(req.sessionId, hostId, true, "share-1", "127.0.0.1");
        assertThat(granted.status).isEqualTo(Status.GRANTED);
        assertThat(cap.verifyToken(granted.latestCapabilityToken, clock.instant())).isPresent();

        // Wrong shareId rejected
        assertThatThrownBy(() -> mgr.assertCanSendControlEvent(req.sessionId, ctrlId, "share-other", "127.0.0.1"))
                .isInstanceOf(IllegalStateException.class);

        // Restarting share with new shareId immediately invalidates previous grant
        mgr.startShare("call-1", "share-2", hostId, "127.0.0.1");
        assertThat(granted.status).isEqualTo(Status.ENDED);
        assertThat(granted.endReason).isEqualTo(EndReason.SHARE_RESTARTED);
        assertThat(audit.verifyChain()).isTrue();
    }

    @Test
    void requestRateLimitAndTimeoutAndHeartbeatAndMaxDuration() {
        var clock = new MutableClock();
        var cap = new RemoteControlCapabilityService("test-secret-key-for-remote-control-0123456789");
        var audit = new RemoteControlAuditService();
        var mgr = new RemoteControlSessionManager(cap, audit, clock);

        mgr.startShare("call-2", "share-a", hostId, "127.0.0.1");

        // 3 requests/min allowed, 4th rejected
        for (int i = 0; i < 3; i++) {
            var s = mgr.requestControl("call-2", "share-a", ctrlId, "mouse-only", "127.0.0.1");
            mgr.respondToRequest(s.sessionId, hostId, false, "share-a", "127.0.0.1");
            assertThat(s.endReason).isEqualTo(EndReason.DENIED);
        }
        assertThatThrownBy(() -> mgr.requestControl("call-2", "share-a", ctrlId, "mouse-only", "127.0.0.1"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Too many");

        // Advance 61s -> window resets -> request expires after 30s if unanswered
        clock.advanceSeconds(61);
        var expReq = mgr.requestControl("call-2", "share-a", ctrlId, "mouse-only", "127.0.0.1");
        clock.advanceSeconds(31);
        mgr.sweepExpired(clock.instant());
        assertThat(expReq.status).isEqualTo(Status.ENDED);
        assertThat(expReq.endReason).isEqualTo(EndReason.REQUEST_TIMEOUT);

        // Grant -> 3 missed heartbeats (7s) ends with CONNECTION_LOST
        var hbReq = mgr.requestControl("call-2", "share-a", ctrlId, "mouse-only", "127.0.0.1");
        mgr.respondToRequest(hbReq.sessionId, hostId, true, "share-a", "127.0.0.1");
        clock.advanceSeconds(7);
        mgr.sweepExpired(clock.instant());
        assertThat(hbReq.status).isEqualTo(Status.ENDED);
        assertThat(hbReq.endReason).isEqualTo(EndReason.CONNECTION_LOST);

        // Grant -> keepalive heartbeats -> max 30m duration ends with GRANT_EXPIRED
        clock.advanceSeconds(65);
        var maxReq = mgr.requestControl("call-2", "share-a", ctrlId, "full", "127.0.0.1");
        mgr.respondToRequest(maxReq.sessionId, hostId, true, "share-a", "127.0.0.1");
        for (int i = 0; i < 31; i++) {
            clock.advanceSeconds(60);
            mgr.recordHeartbeat(maxReq.sessionId, hostId, "127.0.0.1");
            mgr.recordHeartbeat(maxReq.sessionId, ctrlId, "127.0.0.1");
        }
        mgr.sweepExpired(clock.instant());
        assertThat(maxReq.status).isEqualTo(Status.ENDED);
        assertThat(maxReq.endReason).isEqualTo(EndReason.GRANT_EXPIRED);
        assertThat(audit.verifyChain()).isTrue();
    }

    @Test
    void stopShare_disconnect_and_killSwitch_autoTerminate() {
        var clock = new MutableClock();
        var cap = new RemoteControlCapabilityService("test-secret-key-for-remote-control-0123456789");
        var audit = new RemoteControlAuditService();
        var mgr = new RemoteControlSessionManager(cap, audit, clock);

        mgr.startShare("call-3", "share-x", hostId, "127.0.0.1");
        var s1 = mgr.requestControl("call-3", "share-x", ctrlId, "mouse-only", "127.0.0.1");
        mgr.respondToRequest(s1.sessionId, hostId, true, "share-x", "127.0.0.1");
        mgr.stopShare("call-3", "share-x", hostId, "127.0.0.1");
        assertThat(s1.endReason).isEqualTo(EndReason.SHARE_STOPPED);

        mgr.startShare("call-3", "share-y", hostId, "127.0.0.1");
        var s2 = mgr.requestControl("call-3", "share-y", ctrlId, "mouse-only", "127.0.0.1");
        mgr.respondToRequest(s2.sessionId, hostId, true, "share-y", "127.0.0.1");
        mgr.endSession(s2.sessionId, hostId, EndReason.KILL_SWITCH, "127.0.0.1");
        assertThat(s2.endReason).isEqualTo(EndReason.KILL_SWITCH);

        mgr.startShare("call-3", "share-z", hostId, "127.0.0.1");
        var s3 = mgr.requestControl("call-3", "share-z", ctrlId, "mouse-only", "127.0.0.1");
        mgr.respondToRequest(s3.sessionId, hostId, true, "share-z", "127.0.0.1");
        mgr.handleParticipantDisconnected(ctrlId, "127.0.0.1");
        assertThat(s3.endReason).isEqualTo(EndReason.CONTROLLER_LEFT);

        assertThat(audit.verifyChain()).isTrue();
    }
}
