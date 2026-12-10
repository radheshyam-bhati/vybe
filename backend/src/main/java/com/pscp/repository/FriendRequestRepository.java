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

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.sender.id = :senderId AND fr.receiver.id = :receiverId")
    Optional<FriendRequest> findBySenderIdAndReceiverId(@Param("senderId") UUID senderId,
                                                        @Param("receiverId") UUID receiverId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.receiver.id = :receiverId AND fr.status = :status")
    List<FriendRequest> findByReceiverIdAndStatus(@Param("receiverId") UUID receiverId,
                                                  @Param("status") String status);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.receiver.id = :receiverId")
    List<FriendRequest> findByReceiverId(@Param("receiverId") UUID receiverId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.sender.id = :senderId")
    List<FriendRequest> findBySenderId(@Param("senderId") UUID senderId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.receiver.id = :userId AND fr.status = 'PENDING'")
    List<FriendRequest> findPendingReceived(@Param("userId") UUID userId);

    @Query("SELECT fr FROM FriendRequest fr WHERE fr.sender.id = :userId AND fr.status = 'PENDING'")
    List<FriendRequest> findPendingSent(@Param("userId") UUID userId);
}
