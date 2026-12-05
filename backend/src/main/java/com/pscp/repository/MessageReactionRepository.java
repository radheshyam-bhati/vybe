package com.pscp.repository;

import com.pscp.entity.MessageReaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageReactionRepository extends JpaRepository<MessageReaction, UUID> {

    List<MessageReaction> findByMessageId(UUID messageId);

    Optional<MessageReaction> findByMessageIdAndUserIdAndReaction(UUID messageId, UUID userId, String reaction);

    boolean existsByMessageIdAndUserIdAndReaction(UUID messageId, UUID userId, String reaction);

    void deleteByMessageId(UUID messageId);
}