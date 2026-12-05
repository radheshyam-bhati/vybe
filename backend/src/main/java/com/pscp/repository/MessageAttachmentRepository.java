package com.pscp.repository;

import com.pscp.entity.MessageAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageAttachmentRepository extends JpaRepository<MessageAttachment, UUID> {

    List<MessageAttachment> findByConversationId(UUID conversationId);

    List<MessageAttachment> findByMessageId(UUID messageId);

    Optional<MessageAttachment> findByIdAndConversationId(UUID id, UUID conversationId);
}