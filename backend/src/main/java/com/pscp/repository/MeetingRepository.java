package com.pscp.repository;

import com.pscp.entity.Meeting;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MeetingRepository extends JpaRepository<Meeting, UUID> {

    List<Meeting> findByCreatorIdOrderByStartTimeDesc(UUID creatorId);

    List<Meeting> findByConversationId(UUID conversationId);

    @Query("SELECT m FROM Meeting m WHERE m.creatorId = :userId OR m.conversationId IN (SELECT cm.conversation.id FROM ConversationMember cm WHERE cm.user.id = :userId)")
    List<Meeting> findByUserId(@Param("userId") UUID userId);

    List<Meeting> findByStatus(String status);

    java.util.Optional<Meeting> findByJoinUrl(String joinUrl);
}
