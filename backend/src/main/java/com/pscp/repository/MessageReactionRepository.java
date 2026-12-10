package com.pscp.repository;

import com.pscp.entity.MessageReaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MessageReactionRepository extends JpaRepository<MessageReaction, UUID> {

    @Query("SELECT r FROM MessageReaction r WHERE r.message.id = :messageId")
    List<MessageReaction> findByMessageId(@Param("messageId") UUID messageId);

    @Query("SELECT r FROM MessageReaction r WHERE r.message.id = :messageId AND r.user.id = :userId")
    List<MessageReaction> findByMessageIdAndUserId(@Param("messageId") UUID messageId,
                                                   @Param("userId") UUID userId);

    @Query("SELECT r FROM MessageReaction r WHERE r.message.id = :messageId AND r.user.id = :userId AND r.reaction = :reaction")
    Optional<MessageReaction> findByMessageIdAndUserIdAndReaction(@Param("messageId") UUID messageId,
                                                                  @Param("userId") UUID userId,
                                                                  @Param("reaction") String reaction);

    @Query("SELECT COUNT(r) > 0 FROM MessageReaction r WHERE r.message.id = :messageId AND r.user.id = :userId AND r.reaction = :reaction")
    boolean existsByMessageIdAndUserIdAndReaction(@Param("messageId") UUID messageId,
                                                  @Param("userId") UUID userId,
                                                  @Param("reaction") String reaction);

    @Modifying
    @Query("DELETE FROM MessageReaction r WHERE r.message.id = :messageId")
    void deleteByMessageId(@Param("messageId") UUID messageId);
}
