package com.pscp.repository;

import com.pscp.entity.CallSession;
import com.pscp.entity.CallParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CallServiceRepository extends JpaRepository<CallSession, UUID> {

    List<CallSession> findByConversationId(UUID conversationId);

    @Query("SELECT c FROM CallSession c WHERE c.conversationId = :conversationId AND c.status IN ('INITIATED', 'RINGING', 'CONNECTED')")
    Optional<CallSession> findActiveCallByConversation(@Param("conversationId") UUID conversationId);

    @Query("SELECT cp FROM CallParticipant cp WHERE cp.callSessionId = :callId AND cp.userId = :userId")
    Optional<CallParticipant> findParticipant(@Param("callId") UUID callId, @Param("userId") UUID userId);

    @Query("SELECT cp FROM CallParticipant cp WHERE cp.callSessionId = :callId")
    List<CallParticipant> findParticipants(@Param("callId") UUID callId);
}