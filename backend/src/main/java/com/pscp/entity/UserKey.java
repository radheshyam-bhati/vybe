package com.pscp.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.annotations.UuidGenerator;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "user_keys", indexes = {
    @Index(name = "idx_user_keys_user", columnList = "user_id", unique = true),
    @Index(name = "idx_user_keys_device", columnList = "device_id")
})
public class UserKey {

    @Id
    @UuidGenerator
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "device_id")
    private UUID deviceId;

    @Size(max = 200)
    @Column(name = "identity_public_key", nullable = false)
    private String identityPublicKey;

    @Size(max = 200)
    @Column(name = "signed_prekey", nullable = false)
    private String signedPrekey;

    @Size(max = 500)
    @Column(name = "signed_prekey_signature", nullable = false)
    private String signedPrekeySignature;

    @Column(name = "one_time_prekeys", columnDefinition = "TEXT")
    private String oneTimePrekeys; // JSON array

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    // Getters and setters
    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }

    public UUID getDeviceId() { return deviceId; }
    public void setDeviceId(UUID deviceId) { this.deviceId = deviceId; }

    public String getIdentityPublicKey() { return identityPublicKey; }
    public void setIdentityPublicKey(String identityPublicKey) { this.identityPublicKey = identityPublicKey; }

    public String getSignedPrekey() { return signedPrekey; }
    public void setSignedPrekey(String signedPrekey) { this.signedPrekey = signedPrekey; }

    public String getSignedPrekeySignature() { return signedPrekeySignature; }
    public void setSignedPrekeySignature(String signedPrekeySignature) { this.signedPrekeySignature = signedPrekeySignature; }

    public String getOneTimePrekeys() { return oneTimePrekeys; }
    public void setOneTimePrekeys(String oneTimePrekeys) { this.oneTimePrekeys = oneTimePrekeys; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}