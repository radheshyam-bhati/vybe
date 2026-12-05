package com.pscp.repository;

import com.pscp.entity.SecurityAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface SecurityAuditLogRepository extends JpaRepository<SecurityAuditLog, UUID> {
    List<SecurityAuditLog> findByUserIdOrderByCreatedAtDesc(UUID userId);
    List<SecurityAuditLog> findByEventTypeOrderByCreatedAtDesc(String eventType);
    List<SecurityAuditLog> findByCreatedAtBetweenOrderByCreatedAtDesc(Instant from, Instant to);
    long countByEventTypeAndCreatedAtAfter(String eventType, Instant after);
}
