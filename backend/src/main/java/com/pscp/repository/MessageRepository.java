package com.pscp.repository;

import com.pscp.entity.Message;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface MessageRepository extends JpaRepository<Message, UUID> {
    List<Message> findByConversationIdOrderByCreatedAtAsc(UUID conversationId);
    List<Message> findByConversationIdAndCreatedAtAfter(UUID conversationId, Instant after);

    // Eager-fetch sender+conversation so offline delivery (deliverOfflineMessages)
    // doesn't hit a LazyInitializationException outside the persistence context.
    @EntityGraph(attributePaths = {"sender", "conversation"})
    List<Message> findBySenderId(UUID senderId);
    List<Message> findByThreadRootMessageId(UUID messageId);
    long countByCreatedAtBetween(Instant start, Instant end);
    List<Message> findByConversationIdAndCreatedAtBetweenOrderByCreatedAtAsc(UUID conversationId, Instant start, Instant end);
    List<Message> findByConversationIdAndMessageTypeOrderByCreatedAtDesc(UUID conversationId, String messageType);
}
