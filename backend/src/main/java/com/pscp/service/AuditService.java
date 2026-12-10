package com.pscp.service;

import com.pscp.entity.Admin;
import com.pscp.entity.AuditLog;
import com.pscp.repository.AuditLogRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class AuditService {

    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional
    public void log(Admin admin, String action, String entity, UUID entityId, String details, String ipAddress) {
        AuditLog log = new AuditLog();
        log.setAdmin(admin);
        log.setAction(action);
        log.setEntity(entity);
        log.setEntityId(entityId);
        log.setDetails(details);
        log.setIpAddress(ipAddress);
        auditLogRepository.save(log);
    }

    @Transactional
    public void log(Admin admin, String action, String entity, UUID entityId) {
        log(admin, action, entity, entityId, null, null);
    }
}
