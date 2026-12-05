package com.pscp.repository;

import com.pscp.entity.UserKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserKeyRepository extends JpaRepository<UserKey, UUID> {

    Optional<UserKey> findByUserId(UUID userId);

    Optional<UserKey> findByUserIdAndDeviceId(UUID userId, UUID deviceId);

    Optional<UserKey> findByDeviceId(UUID deviceId);
}