package com.pscp.repository;

import com.pscp.entity.Session;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface SessionRepository extends JpaRepository<Session, UUID> {

    Optional<Session> findBySessionTokenHash(String sessionTokenHash);

    List<Session> findByUserId(UUID userId);

    List<Session> findByUserIdAndRevokedFalse(UUID userId);

    Optional<Session> findByDeviceId(UUID deviceId);

    void deleteByUserId(UUID userId);

    void revokeAllUserSessions(UUID userId);

    @Query("UPDATE Session s SET s.revoked = true WHERE s.userId = :userId")
    void revokeAllUserSessionsByUserId(@Param("userId") UUID userId);

    void deleteExpiredSessions();

    @Query("DELETE FROM Session s WHERE s.expiresAt < :now")
    void deleteExpiredSessionsByTime(@Param("now") java.time.Instant now);
}