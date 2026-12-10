package com.pscp.service;

import com.pscp.entity.User;
import com.pscp.entity.UserAuditLog;
import com.pscp.repository.UserAuditLogRepository;
import com.pscp.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class UserAuditService {

    private final UserAuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    public UserAuditService(UserAuditLogRepository auditLogRepository,
                             UserRepository userRepository) {
        this.auditLogRepository = auditLogRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public void log(UUID actorId, String action, UUID targetId, String targetType, String details) {
        User actor = userRepository.findById(actorId).orElse(null);
        if (actor == null) return;

        UserAuditLog log = new UserAuditLog();
        log.setActor(actor);
        log.setAction(action);
        log.setTargetId(targetId);
        log.setTargetType(targetType);
        log.setDetails(details);
        auditLogRepository.save(log);
    }

    @Transactional
    public void log(UUID actorId, String action) {
        log(actorId, action, null, null, null);
    }

    public Page<UserAuditLog> getLogs(Pageable pageable) {
        return auditLogRepository.findAllByOrderByCreatedAtDesc(pageable);
    }

    public Page<UserAuditLog> getLogsByActor(UUID actorId, Pageable pageable) {
        return auditLogRepository.findByActorIdOrderByCreatedAtDesc(actorId, pageable);
    }

    public Page<UserAuditLog> getLogsByAction(String action, Pageable pageable) {
        return auditLogRepository.findByActionOrderByCreatedAtDesc(action, pageable);
    }
}
