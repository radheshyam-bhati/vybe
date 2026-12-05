package com.pscp.repository;

import com.pscp.entity.MfaTrustedDevice;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface MfaTrustedDeviceRepository extends JpaRepository<MfaTrustedDevice, UUID> {
    Optional<MfaTrustedDevice> findByUserIdAndDeviceId(UUID userId, UUID deviceId);
    void deleteByUserId(UUID userId);
}
