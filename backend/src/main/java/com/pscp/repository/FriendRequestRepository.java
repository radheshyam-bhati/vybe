package com.pscp.repository;

import com.pscp.entity.FriendRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendRequestRepository extends JpaRepository<FriendRequest, UUID> {
    Optional<FriendRequest> findBySenderIdAndReceiverId(UUID senderId, UUID receiverId);
    List<FriendRequest> findByReceiverIdAndStatus(UUID receiverId, String status);
    List<FriendRequest> findBySenderId(UUID senderId);
    List<FriendRequest> findByReceiverId(UUID receiverId);
}
