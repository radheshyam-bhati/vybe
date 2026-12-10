package com.pscp.repository;

import com.pscp.entity.UserAuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface UserAuditLogRepository extends JpaRepository<UserAuditLog, UUID> {
    Page<UserAuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @Query("SELECT a FROM UserAuditLog a WHERE a.actor.id = :actorId ORDER BY a.createdAt DESC")
    Page<UserAuditLog> findByActorIdOrderByCreatedAtDesc(@Param("actorId") UUID actorId, Pageable pageable);

    Page<UserAuditLog> findByActionOrderByCreatedAtDesc(String action, Pageable pageable);
}
