package com.pscp.repository;

import com.pscp.entity.MessageAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageAttachmentRepository extends JpaRepository<MessageAttachment, UUID> {

    @Query("SELECT a FROM MessageAttachment a WHERE a.message.conversation.id = :conversationId")
    List<MessageAttachment> findByConversationId(@Param("conversationId") UUID conversationId);

    @Query("SELECT a FROM MessageAttachment a WHERE a.message.id = :messageId")
    List<MessageAttachment> findByMessageId(@Param("messageId") UUID messageId);

    @Query("SELECT a FROM MessageAttachment a WHERE a.id = :id AND a.message.conversation.id = :conversationId")
    Optional<MessageAttachment> findByIdAndConversationId(@Param("id") UUID id,
                                                          @Param("conversationId") UUID conversationId);
}
