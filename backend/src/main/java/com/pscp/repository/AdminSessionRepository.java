package com.pscp.repository;

import com.pscp.entity.AdminSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface AdminSessionRepository extends JpaRepository<AdminSession, UUID> {

    Optional<AdminSession> findBySessionTokenHash(String sessionTokenHash);

    void revokeAllAdminSessions(UUID adminId);

    void deleteExpiredSessions();
}