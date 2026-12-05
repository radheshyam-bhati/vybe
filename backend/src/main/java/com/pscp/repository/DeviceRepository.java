package com.pscp.repository;

import com.pscp.entity.Device;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface DeviceRepository extends JpaRepository<Device, UUID> {
    Optional<Device> findByDeviceUuid(String deviceUuid);
    List<Device> findByUserId(UUID userId);
    // Keys are uploaded/consumed per-device: always target the most recently
    // created device so the bundle served to peers matches the keys the user's
    // current client just uploaded (devices.get(0) would serve a stale row once
    // a user logs in from a second device).
    List<Device> findByUserIdOrderByCreatedAtDesc(UUID userId);
}
