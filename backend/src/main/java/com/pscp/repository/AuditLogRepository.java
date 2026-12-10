package com.pscp.repository;

import com.pscp.entity.AuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {

    @Query("SELECT a FROM AuditLog a WHERE a.admin.id = :adminId ORDER BY a.createdAt DESC")
    Page<AuditLog> findByAdminIdOrderByCreatedAtDesc(@Param("adminId") UUID adminId, Pageable pageable);

    Page<AuditLog> findByCreatedAtBetweenOrderByCreatedAtDesc(Instant from, Instant to, Pageable pageable);

    @Query("SELECT a FROM AuditLog a WHERE a.entity = :entityType AND a.entityId = :entityId")
    List<AuditLog> findByEntityTypeAndEntityId(@Param("entityType") String entityType,
                                                @Param("entityId") UUID entityId);

    @Query("SELECT a FROM AuditLog a WHERE a.admin.id = :adminId")
    List<AuditLog> findByAdminId(@Param("adminId") UUID adminId);
}
