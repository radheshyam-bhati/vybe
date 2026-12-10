package com.pscp.service;

import com.pscp.enums.Permission;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.RoleRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.nio.file.AccessDeniedException;
import java.util.UUID;

@Service
public class PermissionService {

    private static final Logger log = LoggerFactory.getLogger("vybe.security.PERMISSION");

    private final ConversationMemberRepository memberRepository;
    private final RoleRepository roleRepository;

    public PermissionService(ConversationMemberRepository memberRepository,
                             RoleRepository roleRepository) {
        this.memberRepository = memberRepository;
        this.roleRepository = roleRepository;
    }

    public boolean checkPermission(UUID userId, UUID groupId, Permission required) {
        long perms = getUserPermissions(userId, groupId);
        return Permission.hasPermission(perms, required);
    }

    public void checkPermissionOrThrow(UUID userId, UUID groupId, Permission required) throws AccessDeniedException {
        if (!checkPermission(userId, groupId, required)) {
            log.warn("Permission denied: userId={} groupId={} required={}", userId, groupId, required);
            throw new AccessDeniedException("Missing required permission: " + required);
        }
    }

    public long getUserPermissions(UUID userId, UUID groupId) {
        var membership = memberRepository.findByConversationIdAndUserId(groupId, userId);
        if (membership.isEmpty()) {
            return 0L;
        }

        var member = membership.get();
        UUID roleId = member.getRoleId();

        if (roleId != null) {
            var roleOpt = roleRepository.findById(roleId);
            if (roleOpt.isPresent()) {
                return roleOpt.get().getPermissions();
            }
        }

        var roles = roleRepository.findByConversationIdOrderBySortOrderAsc(groupId);
        long everyonePerms = 0L;
        for (var r : roles) {
            if ("@everyone".equals(r.getName())) {
                everyonePerms = r.getPermissions();
                break;
            }
        }

        return everyonePerms != 0L ? everyonePerms : Permission.READ.getBit();
    }
}
