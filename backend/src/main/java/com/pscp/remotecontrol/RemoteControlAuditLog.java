package com.pscp.remotecontrol;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "remote_control_audit_logs")
public class RemoteControlAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true)
    private long seq;

    @Column(nullable = false)
    private Instant timestamp;

    @Column(name = "event_type", nullable = false, length = 64)
    private String eventType;

    @Column(name = "call_id", length = 128)
    private String callId;

    @Column(name = "share_id", length = 128)
    private String shareId;

    @Column(name = "session_id", length = 128)
    private String sessionId;

    @Column(name = "actor_id", length = 128)
    private String actorId;

    @Column(name = "device_or_ip", length = 128)
    private String deviceOrIp;

    @Column(nullable = false, length = 32)
    private String outcome;

    @Column(columnDefinition = "TEXT")
    private String detail;

    @Column(name = "prev_hash", nullable = false, length = 64)
    private String prevHash;

    @Column(nullable = false, length = 64)
    private String hash;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public long getSeq() { return seq; }
    public void setSeq(long seq) { this.seq = seq; }
    public Instant getTimestamp() { return timestamp; }
    public void setTimestamp(Instant timestamp) { this.timestamp = timestamp; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public String getCallId() { return callId; }
    public void setCallId(String callId) { this.callId = callId; }
    public String getShareId() { return shareId; }
    public void setShareId(String shareId) { this.shareId = shareId; }
    public String getSessionId() { return sessionId; }
    public void setSessionId(String sessionId) { this.sessionId = sessionId; }
    public String getActorId() { return actorId; }
    public void setActorId(String actorId) { this.actorId = actorId; }
    public String getDeviceOrIp() { return deviceOrIp; }
    public void setDeviceOrIp(String deviceOrIp) { this.deviceOrIp = deviceOrIp; }
    public String getOutcome() { return outcome; }
    public void setOutcome(String outcome) { this.outcome = outcome; }
    public String getDetail() { return detail; }
    public void setDetail(String detail) { this.detail = detail; }
    public String getPrevHash() { return prevHash; }
    public void setPrevHash(String prevHash) { this.prevHash = prevHash; }
    public String getHash() { return hash; }
    public void setHash(String hash) { this.hash = hash; }
}
