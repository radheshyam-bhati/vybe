package com.pscp.repository;

import com.pscp.entity.MessageRead;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageReadRepository extends JpaRepository<MessageRead, UUID> {

    @Query("SELECT mr FROM MessageRead mr WHERE mr.message.id = :messageId AND mr.user.id = :userId")
    Optional<MessageRead> findByMessageIdAndUserId(@Param("messageId") UUID messageId,
                                                   @Param("userId") UUID userId);

    @Query("SELECT COUNT(mr) > 0 FROM MessageRead mr WHERE mr.message.id = :messageId AND mr.user.id = :userId")
    boolean existsByMessageIdAndUserId(@Param("messageId") UUID messageId,
                                       @Param("userId") UUID userId);
}
