package com.pscp.repository;

import com.pscp.entity.Session;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface SessionRepository extends JpaRepository<Session, UUID> {

    Optional<Session> findBySessionTokenHash(String sessionTokenHash);

    @Query("SELECT s FROM Session s WHERE s.user.id = :userId")
    List<Session> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT s FROM Session s WHERE s.user.id = :userId AND s.revoked = false")
    List<Session> findByUserIdAndRevokedFalse(@Param("userId") UUID userId);

    @Query("SELECT s FROM Session s WHERE s.device.id = :deviceId")
    Optional<Session> findByDeviceId(@Param("deviceId") UUID deviceId);

    @Modifying
    @Query("DELETE FROM Session s WHERE s.user.id = :userId")
    void deleteByUserId(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM Session s WHERE s.device.id = :deviceId")
    void deleteByDeviceId(@Param("deviceId") UUID deviceId);

    @Modifying
    @Query("UPDATE Session s SET s.revoked = true WHERE s.user.id = :userId")
    void revokeAllUserSessions(@Param("userId") UUID userId);

    @Modifying
    @Query("UPDATE Session s SET s.revoked = true WHERE s.user.id = :userId")
    void revokeAllUserSessionsByUserId(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM Session s WHERE s.expiresAt < CURRENT_TIMESTAMP")
    void deleteExpiredSessions();

    @Modifying
    @Query("DELETE FROM Session s WHERE s.expiresAt < :now")
    void deleteExpiredSessionsByTime(@Param("now") Instant now);
}
