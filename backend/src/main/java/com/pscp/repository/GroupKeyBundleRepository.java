package com.pscp.repository;

import com.pscp.entity.GroupKeyBundle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GroupKeyBundleRepository extends JpaRepository<GroupKeyBundle, UUID> {

    @Query("SELECT g FROM GroupKeyBundle g WHERE g.conversation.id = :conversationId")
    List<GroupKeyBundle> findByConversationId(@Param("conversationId") UUID conversationId);

    @Query("SELECT g FROM GroupKeyBundle g WHERE g.conversation.id = :conversationId AND g.recipientDevice.id = :recipientDeviceId")
    List<GroupKeyBundle> findByConversationIdAndRecipientDeviceId(@Param("conversationId") UUID conversationId,
                                                                  @Param("recipientDeviceId") UUID recipientDeviceId);

    @Query("SELECT g FROM GroupKeyBundle g WHERE g.conversation.id = :conversationId AND g.sender.id = :senderDeviceId AND g.recipientDevice.id = :recipientDeviceId")
    Optional<GroupKeyBundle> findByConversationIdAndSenderDeviceIdAndRecipientDeviceId(
            @Param("conversationId") UUID conversationId,
            @Param("senderDeviceId") UUID senderDeviceId,
            @Param("recipientDeviceId") UUID recipientDeviceId);

    @Modifying
    @Query("DELETE FROM GroupKeyBundle g WHERE g.conversation.id = :conversationId")
    void deleteByConversationId(@Param("conversationId") UUID conversationId);
}
