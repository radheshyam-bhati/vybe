package com.pscp.repository;

import com.pscp.entity.Session;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface SessionRepository extends JpaRepository<Session, UUID> {
    Optional<Session> findBySessionTokenHash(String sessionTokenHash);
    void deleteByUserId(UUID userId);
    void deleteByDeviceId(UUID deviceId);
    void deleteByExpiresAtBefore(LocalDateTime time);
}
