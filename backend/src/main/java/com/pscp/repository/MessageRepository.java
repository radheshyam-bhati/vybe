package com.pscp.repository;

import com.pscp.entity.Message;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageRepository extends JpaRepository<Message, UUID> {

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId ORDER BY m.createdAt DESC")
    Page<Message> findByConversationIdOrderByCreatedAtDesc(@Param("conversationId") UUID conversationId,
                                                           Pageable pageable);

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId ORDER BY m.createdAt ASC")
    List<Message> findByConversationIdOrderByCreatedAtAsc(@Param("conversationId") UUID conversationId);

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId AND m.createdAt < :before ORDER BY m.createdAt DESC")
    List<Message> findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(
            @Param("conversationId") UUID conversationId,
            @Param("before") Instant before,
            Pageable pageable);

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId AND m.createdAt BETWEEN :from AND :to ORDER BY m.createdAt ASC")
    List<Message> findByConversationIdAndCreatedAtBetweenOrderByCreatedAtAsc(
            @Param("conversationId") UUID conversationId,
            @Param("from") Instant from,
            @Param("to") Instant to);

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId AND m.messageType = :messageType ORDER BY m.createdAt DESC")
    List<Message> findByConversationIdAndMessageTypeOrderByCreatedAtDesc(
            @Param("conversationId") UUID conversationId,
            @Param("messageType") String messageType);

    @Query("SELECT m FROM Message m WHERE m.sender.id = :senderId")
    List<Message> findBySenderId(@Param("senderId") UUID senderId);

    @Query("SELECT COUNT(m) FROM Message m WHERE m.conversation.id = :conversationId")
    long countByConversationId(@Param("conversationId") UUID conversationId);

    long countByCreatedAtBetween(Instant from, Instant to);

    @Query("SELECT m FROM Message m WHERE m.conversation.id = :conversationId AND m.createdAt > :since ORDER BY m.createdAt ASC")
    List<Message> findByConversationIdAndCreatedAtAfter(@Param("conversationId") UUID conversationId,
                                                        @Param("since") Instant since);

    @Query("SELECT m FROM Message m WHERE m.id = :id AND m.conversation.id = :conversationId")
    Optional<Message> findByIdAndConversationId(@Param("id") UUID id,
                                                @Param("conversationId") UUID conversationId);

    @Query("SELECT m FROM Message m WHERE m.threadRootMessage.id = :threadRootId ORDER BY m.createdAt ASC")
    List<Message> findThreadMessages(@Param("threadRootId") UUID threadRootId);

    @Query("SELECT m FROM Message m WHERE m.replyToMessage.id = :parentId ORDER BY m.createdAt ASC")
    List<Message> findReplies(@Param("parentId") UUID parentId);
}
