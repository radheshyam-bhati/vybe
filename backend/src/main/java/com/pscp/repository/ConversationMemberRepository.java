package com.pscp.repository;

import com.pscp.entity.ConversationMember;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationMemberRepository extends JpaRepository<ConversationMember, UUID> {
    @EntityGraph(attributePaths = {"user", "conversation"})
    List<ConversationMember> findByUserId(UUID userId);

    @EntityGraph(attributePaths = {"user", "conversation"})
    List<ConversationMember> findByConversationId(UUID conversationId);

    @EntityGraph(attributePaths = {"user", "conversation"})
    Optional<ConversationMember> findByConversationIdAndUserId(UUID conversationId, UUID userId);
}
