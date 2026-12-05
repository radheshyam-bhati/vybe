package com.pscp.repository;

import com.pscp.entity.UserAuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface UserAuditLogRepository extends JpaRepository<UserAuditLog, UUID> {
    Page<UserAuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);
    Page<UserAuditLog> findByActorIdOrderByCreatedAtDesc(UUID actorId, Pageable pageable);
    Page<UserAuditLog> findByActionOrderByCreatedAtDesc(String action, Pageable pageable);
}
