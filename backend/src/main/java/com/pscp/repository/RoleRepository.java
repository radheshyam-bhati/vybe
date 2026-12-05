package com.pscp.repository;

import com.pscp.entity.Role;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoleRepository extends JpaRepository<Role, UUID> {
    List<Role> findByConversationIdOrderBySortOrderAsc(UUID conversationId);
    Optional<Role> findByConversationIdAndId(UUID conversationId, UUID id);
}
