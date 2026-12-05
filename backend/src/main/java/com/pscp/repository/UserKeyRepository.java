package com.pscp.repository;

import com.pscp.entity.UserKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface UserKeyRepository extends JpaRepository<UserKey, UUID> {
    List<UserKey> findByUserId(UUID userId);
    List<UserKey> findByUserIdAndDeviceId(UUID userId, UUID deviceId);
}
