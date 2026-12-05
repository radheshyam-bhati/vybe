package com.pscp.controller;

import com.pscp.entity.Role;
import com.pscp.enums.Permission;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import com.pscp.repository.RoleRepository;
import com.pscp.service.PermissionService;
import com.pscp.service.UserAuditService;
import com.pscp.service.UserSessionExtractor;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.file.AccessDeniedException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "Roles", description = "Role-based access control for group conversations")
@RestController
@RequestMapping("/api/groups/{groupId}/roles")
public class RoleController {

    private final RoleRepository roleRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;
    private final PermissionService permissionService;
    private final UserSessionExtractor sessionExtractor;
    private final UserAuditService auditService;

    public RoleController(RoleRepository roleRepository,
                          ConversationRepository conversationRepository,
                          ConversationMemberRepository memberRepository,
                          PermissionService permissionService,
                          UserSessionExtractor sessionExtractor,
                          UserAuditService auditService) {
        this.roleRepository = roleRepository;
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.permissionService = permissionService;
        this.sessionExtractor = sessionExtractor;
        this.auditService = auditService;
    }

    @GetMapping
    public ResponseEntity<?> listRoles(@PathVariable UUID groupId, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var convOpt = conversationRepository.findById(groupId);
        if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
        }

        var membership = memberRepository.findByConversationIdAndUserId(groupId, userOpt.get().getId());
        if (membership.isEmpty()) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Not a member."));
        }

        List<Role> roles = roleRepository.findByConversationIdOrderBySortOrderAsc(groupId);
        var list = roles.stream().map(this::roleToMap).toList();
        return ResponseEntity.ok(Map.of("success", true, "data", list));
    }

    @PostMapping
    public ResponseEntity<?> createRole(@PathVariable UUID groupId,
                                         @RequestBody Map<String, Object> body,
                                         HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        try {
            permissionService.checkPermissionOrThrow(userOpt.get().getId(), groupId, Permission.MANAGE_ROLES);
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        }

        var convOpt = conversationRepository.findById(groupId);
        if (convOpt.isEmpty() || !convOpt.get().isGroup()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Group not found."));
        }

        String name = (String) body.get("name");
        if (name == null || name.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Role name is required."));
        }

        Role role = new Role();
        role.setConversation(convOpt.get());
        role.setName(name);
        if (body.containsKey("color")) {
            role.setColor((String) body.get("color"));
        }
        if (body.containsKey("permissions")) {
            role.setPermissions(((Number) body.get("permissions")).longValue());
        }
        if (body.containsKey("sortOrder")) {
            role.setSortOrder(((Number) body.get("sortOrder")).intValue());
        }
        role = roleRepository.save(role);

        auditService.log(userOpt.get().getId(), "CREATE_ROLE", role.getId(), "Role",
                "{\"groupId\":\"" + groupId + "\",\"name\":\"" + name + "\"}");

        return ResponseEntity.ok(Map.of("success", true, "data", roleToMap(role)));
    }

    @PutMapping("/{roleId}")
    public ResponseEntity<?> updateRole(@PathVariable UUID groupId,
                                         @PathVariable UUID roleId,
                                         @RequestBody Map<String, Object> body,
                                         HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        try {
            permissionService.checkPermissionOrThrow(userOpt.get().getId(), groupId, Permission.MANAGE_ROLES);
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        }

        var roleOpt = roleRepository.findByConversationIdAndId(groupId, roleId);
        if (roleOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Role not found."));
        }

        Role role = roleOpt.get();
        if (body.containsKey("name")) {
            String name = (String) body.get("name");
            if (name != null && !name.isBlank()) {
                role.setName(name);
            }
        }
        if (body.containsKey("color")) {
            role.setColor((String) body.get("color"));
        }
        if (body.containsKey("permissions")) {
            role.setPermissions(((Number) body.get("permissions")).longValue());
        }
        if (body.containsKey("sortOrder")) {
            role.setSortOrder(((Number) body.get("sortOrder")).intValue());
        }
        roleRepository.save(role);

        auditService.log(userOpt.get().getId(), "UPDATE_ROLE", roleId, "Role",
                "{\"groupId\":\"" + groupId + "\"}");

        return ResponseEntity.ok(Map.of("success", true, "data", roleToMap(role)));
    }

    @DeleteMapping("/{roleId}")
    public ResponseEntity<?> deleteRole(@PathVariable UUID groupId,
                                         @PathVariable UUID roleId,
                                         HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        try {
            permissionService.checkPermissionOrThrow(userOpt.get().getId(), groupId, Permission.MANAGE_ROLES);
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        }

        var roleOpt = roleRepository.findByConversationIdAndId(groupId, roleId);
        if (roleOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Role not found."));
        }

        roleRepository.delete(roleOpt.get());

        auditService.log(userOpt.get().getId(), "DELETE_ROLE", roleId, "Role",
                "{\"groupId\":\"" + groupId + "\"}");

        return ResponseEntity.ok(Map.of("success", true, "message", "Role deleted."));
    }

    @PutMapping("/members/{userId}")
    public ResponseEntity<?> assignRole(@PathVariable UUID groupId,
                                         @PathVariable UUID userId,
                                         @RequestBody Map<String, Object> body,
                                         HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        try {
            permissionService.checkPermissionOrThrow(userOpt.get().getId(), groupId, Permission.MANAGE_ROLES);
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", e.getMessage()));
        }

        var membership = memberRepository.findByConversationIdAndUserId(groupId, userId);
        if (membership.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Member not found in this group."));
        }

        UUID roleId = null;
        if (body.containsKey("roleId") && body.get("roleId") != null) {
            roleId = UUID.fromString((String) body.get("roleId"));
            var roleOpt = roleRepository.findByConversationIdAndId(groupId, roleId);
            if (roleOpt.isEmpty()) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "Role not found in this group."));
            }
        }

        var member = membership.get();
        member.setRoleId(roleId);
        memberRepository.save(member);

        auditService.log(userOpt.get().getId(), "ASSIGN_ROLE", userId, "User",
                "{\"groupId\":\"" + groupId + "\",\"roleId\":\"" + (roleId != null ? roleId : "null") + "\"}");

        return ResponseEntity.ok(Map.of("success", true, "message", "Role assigned."));
    }

    private Map<String, Object> roleToMap(Role role) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", role.getId().toString());
        map.put("groupId", role.getConversation().getId().toString());
        map.put("name", role.getName());
        map.put("permissions", role.getPermissions());
        map.put("color", role.getColor());
        map.put("position", role.getPosition());
        map.put("sortOrder", role.getSortOrder());
        map.put("createdAt", role.getCreatedAt().toString());
        return map;
    }
}
