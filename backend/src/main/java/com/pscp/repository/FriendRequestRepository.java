package com.pscp.repository;

import com.pscp.entity.FriendRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendRequestRepository extends JpaRepository<FriendRequest, UUID> {

    Optional<FriendRequest> findBySenderIdAndReceiverId(@Param("senderId") UUID senderId, @Param("receiverId") UUID receiverId);

    List<FriendRequest> findByReceiverIdAndStatus(UUID receiverId, String status);

    List<FriendRequest> findBySenderId(UUID senderId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.receiverId = :userId AND fr.status = 'PENDING'")
    List<FriendRequest> findPendingReceived(@Param("userId") UUID userId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.senderId = :userId AND fr.status = 'PENDING'")
    List<FriendRequest> findPendingSent(@Param("userId") UUID userId);
}