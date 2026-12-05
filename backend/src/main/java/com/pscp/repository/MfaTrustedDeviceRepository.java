package com.pscp.repository;

import com.pscp.entity.MfaTrustedDevice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MfaTrustedDeviceRepository extends JpaRepository<MfaTrustedDevice, UUID> {

    List<MfaTrustedDevice> findByUserId(UUID userId);

    Optional<MfaTrustedDevice> findByUserIdAndDeviceId(UUID userId, UUID deviceId);

    void deleteByUserIdAndDeviceId(UUID userId, UUID deviceId);

    void deleteExpiredDevices();
}