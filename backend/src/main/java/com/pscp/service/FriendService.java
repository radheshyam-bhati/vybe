package com.pscp.service;

import com.pscp.entity.FriendRequest;
import com.pscp.entity.Friendship;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class FriendService {

    private final FriendRequestRepository friendRequestRepository;
    private final FriendshipRepository friendshipRepository;

    public FriendService(FriendRequestRepository friendRequestRepository,
                         FriendshipRepository friendshipRepository) {
        this.friendRequestRepository = friendRequestRepository;
        this.friendshipRepository = friendshipRepository;
    }

    public FriendRequest sendFriendRequest(UUID senderId, UUID receiverId) {
        if (senderId.equals(receiverId)) {
            throw new IllegalArgumentException("Cannot send friend request to yourself");
        }

        // Check if already friends
        if (friendshipRepository.existsByUser1IdAndUser2Id(senderId, receiverId) ||
            friendshipRepository.existsByUser1IdAndUser2Id(receiverId, senderId)) {
            throw new IllegalArgumentException("Already friends");
        }

        // Check if request already exists
        Optional<FriendRequest> existing = friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId);
        if (existing.isPresent()) {
            throw new IllegalArgumentException("Friend request already sent");
        }

        // Check reverse
        Optional<FriendRequest> reverse = friendRequestRepository.findBySenderIdAndReceiverId(receiverId, senderId);
        if (reverse.isPresent()) {
            FriendRequest fr = reverse.get();
            if ("PENDING".equals(fr.getStatus())) {
                throw new IllegalArgumentException("Friend request already pending from this user");
            }
        }

        FriendRequest request = new FriendRequest();
        request.setSenderId(senderId);
        request.setReceiverId(receiverId);
        request.setStatus("PENDING");

        return friendRequestRepository.save(request);
    }

    public FriendRequest acceptFriendRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getReceiverId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to accept this request");
        }

        if (!"PENDING".equals(request.getStatus())) {
            throw new IllegalArgumentException("Request is not pending");
        }

        request.setStatus("ACCEPTED");
        request.setRespondedAt(java.time.Instant.now());
        friendRequestRepository.save(request);

        // Create friendship
        Friendship friendship = new Friendship();
        friendship.setUser1Id(request.getSenderId());
        friendship.setUser2Id(request.getReceiverId());
        friendshipRepository.save(friendship);

        return request;
    }

    public FriendRequest declineFriendRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getReceiverId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to decline this request");
        }

        if (!"PENDING".equals(request.getStatus())) {
            throw new IllegalArgumentException("Request is not pending");
        }

        request.setStatus("DECLINED");
        request.setRespondedAt(java.time.Instant.now());
        return friendRequestRepository.save(request);
    }

    public FriendRequest cancelFriendRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getSenderId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to cancel this request");
        }

        if (!"PENDING".equals(request.getStatus())) {
            throw new IllegalArgumentException("Request is not pending");
        }

        request.setStatus("CANCELLED");
        request.setRespondedAt(java.time.Instant.now());
        return friendRequestRepository.save(request);
    }

    public List<UUID> getFriendIds(UUID userId) {
        return friendshipRepository.findFriendIds(userId);
    }

    public boolean areFriends(UUID userId1, UUID userId2) {
        return friendshipRepository.existsByUser1IdAndUser2Id(userId1, userId2) ||
               friendshipRepository.existsByUser1IdAndUser2Id(userId2, userId1);
    }

    public List<FriendRequest> getPendingReceived(UUID userId) {
        return friendRequestRepository.findPendingReceived(userId);
    }

    public List<FriendRequest> getPendingSent(UUID userId) {
        return friendRequestRepository.findPendingSent(userId);
    }

    @Transactional
    public void removeFriend(UUID userId, UUID friendId) {
        friendshipRepository.findByUser1IdAndUser2Id(userId, friendId)
                .or(() -> friendshipRepository.findByUser1IdAndUser2Id(friendId, userId))
                .ifPresent(friendshipRepository::delete);
    }
}