package com.pscp.repository;

import com.pscp.entity.AdminSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AdminSessionRepository extends JpaRepository<AdminSession, UUID> {

    Optional<AdminSession> findBySessionTokenHash(String sessionTokenHash);

    @Modifying
    @Query("UPDATE AdminSession s SET s.revoked = true WHERE s.admin.id = :adminId")
    void revokeAllAdminSessions(@Param("adminId") UUID adminId);

    @Modifying
    @Query("DELETE FROM AdminSession s WHERE s.admin.id = :adminId")
    void deleteByAdminId(@Param("adminId") UUID adminId);

    @Modifying
    @Query("DELETE FROM AdminSession s WHERE s.expiresAt < :now")
    int deleteByExpiresAtBefore(@Param("now") Instant now);
}
