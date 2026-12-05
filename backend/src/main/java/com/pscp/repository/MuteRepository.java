package com.pscp.repository;

import com.pscp.entity.Mute;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MuteRepository extends JpaRepository<Mute, UUID> {
    Optional<Mute> findByUserIdAndGroupId(UUID userId, UUID groupId);
    List<Mute> findByGroupIdOrderByCreatedAtDesc(UUID groupId);
    List<Mute> findByExpiresAtBeforeAndUserId(Instant now, UUID userId);
    List<Mute> findByExpiresAtAfterAndUserIdAndGroupId(Instant now, UUID userId, UUID groupId);
}
