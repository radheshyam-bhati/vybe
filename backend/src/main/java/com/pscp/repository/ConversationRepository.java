package com.pscp.repository;

import com.pscp.entity.Conversation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationRepository extends JpaRepository<Conversation, UUID> {

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm ON c.id = cm.conversationId WHERE cm.userId = :userId")
    List<Conversation> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm1 ON c.id = cm1.conversationId JOIN ConversationMember cm2 ON c.id = cm2.conversationId WHERE cm1.userId = :user1Id AND cm2.userId = :user2Id AND c.isDm = true")
    Optional<Conversation> findDmBetweenUsers(@Param("user1Id") UUID user1Id, @Param("user2Id") UUID user2Id);

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm ON c.id = cm.conversationId WHERE cm.userId = :userId AND c.isGroup = true")
    List<Conversation> findGroupsByUserId(@Param("userId") UUID userId);
}