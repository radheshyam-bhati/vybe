package com.pscp.repository;

import com.pscp.entity.MessageRead;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageReadRepository extends JpaRepository<MessageRead, UUID> {
    List<MessageRead> findByMessageId(UUID messageId);
    Optional<MessageRead> findByMessageIdAndUserId(UUID messageId, UUID userId);
    boolean existsByMessageIdAndUserId(UUID messageId, UUID userId);
}
