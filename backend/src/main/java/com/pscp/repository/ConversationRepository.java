package com.pscp.repository;

import com.pscp.entity.Conversation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ConversationRepository extends JpaRepository<Conversation, UUID> {
    List<Conversation> findByCreatedById(UUID userId);
    List<Conversation> findByDisappearTimerGreaterThan(Integer timer);
    long countByDisappearTimerGreaterThan(Integer timer);
}
