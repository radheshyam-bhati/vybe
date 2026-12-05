package com.pscp.repository;

import com.pscp.entity.GroupKeyBundle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface GroupKeyBundleRepository extends JpaRepository<GroupKeyBundle, UUID> {
    List<GroupKeyBundle> findByConversationId(UUID conversationId);
    List<GroupKeyBundle> findByConversationIdAndRecipientDeviceId(UUID conversationId, UUID recipientDeviceId);
}
