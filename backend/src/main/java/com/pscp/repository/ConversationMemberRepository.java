package com.pscp.repository;

import com.pscp.entity.ConversationMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationMemberRepository extends JpaRepository<ConversationMember, UUID> {

    @Query("SELECT cm FROM ConversationMember cm WHERE cm.conversation.id = :conversationId AND cm.user.id = :userId")
    Optional<ConversationMember> findByConversationIdAndUserId(@Param("conversationId") UUID conversationId,
                                                               @Param("userId") UUID userId);

    @Query("SELECT cm FROM ConversationMember cm WHERE cm.conversation.id = :conversationId")
    List<ConversationMember> findByConversationId(@Param("conversationId") UUID conversationId);

    @Query("SELECT cm FROM ConversationMember cm WHERE cm.user.id = :userId")
    List<ConversationMember> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT cm FROM ConversationMember cm WHERE cm.conversation.id = :conversationId AND cm.role = 'ADMIN'")
    List<ConversationMember> findAdminsByConversationId(@Param("conversationId") UUID conversationId);

    @Query("SELECT COUNT(cm) > 0 FROM ConversationMember cm WHERE cm.conversation.id = :conversationId AND cm.user.id = :userId")
    boolean existsByConversationIdAndUserId(@Param("conversationId") UUID conversationId,
                                            @Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM ConversationMember cm WHERE cm.conversation.id = :conversationId AND cm.user.id = :userId")
    void deleteByConversationIdAndUserId(@Param("conversationId") UUID conversationId,
                                         @Param("userId") UUID userId);
}
