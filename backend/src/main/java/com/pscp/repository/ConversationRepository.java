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

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm ON cm.conversation = c WHERE cm.user.id = :userId")
    List<Conversation> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm1 ON cm1.conversation = c JOIN ConversationMember cm2 ON cm2.conversation = c WHERE cm1.user.id = :user1Id AND cm2.user.id = :user2Id AND c.isDm = true")
    Optional<Conversation> findDmBetweenUsers(@Param("user1Id") UUID user1Id, @Param("user2Id") UUID user2Id);

    @Query("SELECT c FROM Conversation c JOIN ConversationMember cm ON cm.conversation = c WHERE cm.user.id = :userId AND c.isGroup = true")
    List<Conversation> findGroupsByUserId(@Param("userId") UUID userId);

    Optional<Conversation> findByMeetingId(UUID meetingId);

    long countByDisappearTimerGreaterThan(int timer);
}
