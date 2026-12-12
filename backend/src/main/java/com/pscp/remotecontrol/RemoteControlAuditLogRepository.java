package com.pscp.remotecontrol;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RemoteControlAuditLogRepository extends JpaRepository<RemoteControlAuditLog, UUID> {

    Optional<RemoteControlAuditLog> findTopByOrderBySeqDesc();

    List<RemoteControlAuditLog> findAllByOrderBySeqAsc();
}
