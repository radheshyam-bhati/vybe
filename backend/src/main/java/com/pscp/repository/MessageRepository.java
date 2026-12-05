package com.pscp.repository;

import com.pscp.entity.Message;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageRepository extends JpaRepository<Message, UUID> {

    Page<Message> findByConversationIdOrderByCreatedAtDesc(UUID conversationId, Pageable pageable);

    List<Message> findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(UUID conversationId, java.time.Instant before, Pageable pageable);

    @Query("SELECT m FROM Message m WHERE m.conversationId = :conversationId AND m.createdAt > :since ORDER BY m.createdAt ASC")
    List<Message> findByConversationIdAndCreatedAtAfter(@Param("conversationId") UUID conversationId, @Param("since") java.time.Instant since);

    Optional<Message> findByIdAndConversationId(UUID id, UUID conversationId);

    @Query("SELECT m FROM Message m WHERE m.threadRootId = :threadRootId ORDER BY m.createdAt ASC")
    List<Message> findThreadMessages(@Param("threadRootId") UUID threadRootId);

    @Query("SELECT m FROM Message m WHERE m.parentMessageId = :parentId ORDER BY m.createdAt ASC")
    List<Message> findReplies(@Param("parentId") UUID parentId);

    long countByConversationId(UUID conversationId);
}