package com.pscp.repository;

import com.pscp.entity.Role;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoleRepository extends JpaRepository<Role, UUID> {

    @Query("SELECT r FROM Role r WHERE r.conversation.id = :conversationId ORDER BY r.sortOrder ASC")
    List<Role> findByConversationIdOrderBySortOrderAsc(@Param("conversationId") UUID conversationId);

    @Query("SELECT r FROM Role r WHERE r.conversation.id = :conversationId AND r.id = :id")
    Optional<Role> findByConversationIdAndId(@Param("conversationId") UUID conversationId,
                                             @Param("id") UUID id);
}
