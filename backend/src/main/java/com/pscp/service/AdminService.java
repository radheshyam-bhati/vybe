package com.pscp.service;

import com.pscp.dto.AdminDto;
import com.pscp.entity.Admin;
import com.pscp.entity.AuditLog;
import com.pscp.entity.User;
import com.pscp.repository.AdminRepository;
import com.pscp.repository.UserRepository;
import com.pscp.repository.AuditLogRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class AdminService {

    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final AuditLogRepository auditLogRepository;

    public AdminService(AdminRepository adminRepository,
                        UserRepository userRepository,
                        AuditLogRepository auditLogRepository) {
        this.adminRepository = adminRepository;
        this.userRepository = userRepository;
        this.auditLogRepository = auditLogRepository;
    }

    public AdminDto getProfile(UUID adminId) {
        Admin admin = adminRepository.findById(adminId)
                .orElseThrow(() -> new IllegalArgumentException("Admin not found"));
        return AdminDto.fromEntity(admin);
    }

    public Page<AdminDto> listAdmins(Pageable pageable) {
        return adminRepository.findAll(pageable)
                .map(AdminDto::fromEntity);
    }

    public AdminDto createAdmin(UUID userId, String email, String name, String role) {
        if (adminRepository.findByUserEmail(email).isPresent()) {
            throw new IllegalArgumentException("Admin with this email already exists");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Admin admin = new Admin();
        admin.setUser(user);
        admin.setRole(role);
        admin = adminRepository.save(admin);

        return AdminDto.fromEntity(admin);
    }

    @Transactional
    public void suspendUser(UUID userId, boolean suspend, UUID adminId) {
        // Implementation
    }

    public Page<com.pscp.dto.AuditLogDto> getAuditLogs(Pageable pageable) {
        return auditLogRepository.findAll(Pageable.unpaged())
                .map(this::toDto);
    }

    public List<com.pscp.dto.AuditLogDto> getAuditLogsByEntity(String entityType, UUID entityId) {
        return auditLogRepository.findByEntityTypeAndEntityId(entityType, entityId)
                .stream().map(this::toDto).toList();
    }

    private com.pscp.dto.AuditLogDto toDto(AuditLog auditLog) {
        com.pscp.dto.AuditLogDto dto = new com.pscp.dto.AuditLogDto();
        dto.setId(auditLog.getId());
        dto.setAdminId(auditLog.getAdmin() != null ? auditLog.getAdmin().getId() : null);
        dto.setAction(auditLog.getAction());
        dto.setEntity(auditLog.getEntity());
        dto.setEntityId(auditLog.getEntityId());
        dto.setDetails(auditLog.getDetails());
        dto.setIpAddress(auditLog.getIpAddress());
        dto.setCreatedAt(auditLog.getCreatedAt());
        return dto;
    }
}