package com.pscp.repository;

import com.pscp.entity.CallSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface CallSessionRepository extends JpaRepository<CallSession, UUID> {
    List<CallSession> findByConversationId(UUID conversationId);
    List<CallSession> findByCallerId(UUID callerId);
}
