package com.pscp.repository;

import com.pscp.entity.CallSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CallSessionRepository extends JpaRepository<CallSession, UUID> {

    @Query("SELECT c FROM CallSession c LEFT JOIN FETCH c.caller LEFT JOIN FETCH c.conversation WHERE c.id = :id")
    Optional<CallSession> findWithDetailsById(@Param("id") UUID id);

    @Query("SELECT c FROM CallSession c LEFT JOIN FETCH c.caller LEFT JOIN FETCH c.conversation WHERE c.conversation.id = :conversationId ORDER BY c.startedAt DESC")
    List<CallSession> findByConversationId(@Param("conversationId") UUID conversationId);

    @Query("SELECT c FROM CallSession c WHERE c.caller.id = :callerId")
    List<CallSession> findByCallerId(@Param("callerId") UUID callerId);

    @Query("SELECT DISTINCT c FROM CallSession c LEFT JOIN FETCH c.caller LEFT JOIN FETCH c.conversation WHERE c.caller.id = :userId OR c.conversation.id IN (SELECT cm.conversation.id FROM ConversationMember cm WHERE cm.user.id = :userId) ORDER BY c.startedAt DESC")
    List<CallSession> findByUserConversations(@Param("userId") UUID userId);

    @Query("SELECT c FROM CallSession c WHERE c.conversation.id = :conversationId AND c.status IN ('INITIATED', 'RINGING', 'CONNECTED')")
    Optional<CallSession> findActiveCallByConversation(@Param("conversationId") UUID conversationId);

    List<CallSession> findByStatus(String status);
}
