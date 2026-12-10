package com.pscp.service;

import com.pscp.entity.FriendRequest;
import com.pscp.entity.Friendship;
import com.pscp.entity.User;
import com.pscp.repository.BlockedUserRepository;
import com.pscp.repository.FriendRequestRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class FriendRequestService {

    private static final Logger log = LoggerFactory.getLogger(FriendRequestService.class);

    private final FriendRequestRepository friendRequestRepository;
    private final UserRepository userRepository;
    private final BlockedUserRepository blockedUserRepository;
    private final FriendshipRepository friendshipRepository;

    public FriendRequestService(FriendRequestRepository friendRequestRepository,
                                UserRepository userRepository,
                                BlockedUserRepository blockedUserRepository,
                                FriendshipRepository friendshipRepository) {
        this.friendRequestRepository = friendRequestRepository;
        this.userRepository = userRepository;
        this.blockedUserRepository = blockedUserRepository;
        this.friendshipRepository = friendshipRepository;
    }

    @Transactional
    public FriendRequest sendRequest(UUID senderId, String receiverUsername) {
        User sender = userRepository.findById(senderId)
                .orElseThrow(() -> new IllegalArgumentException("Sender not found"));
        User receiver = userRepository.findByUsername(receiverUsername.toLowerCase().trim())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (senderId.equals(receiver.getId())) {
            throw new IllegalArgumentException("Cannot send friend request to yourself");
        }

        if (blockedUserRepository.existsByBlockerIdAndBlockedId(receiver.getId(), senderId)) {
            throw new IllegalArgumentException("Cannot send friend request to this user");
        }

        if (friendshipRepository.existsByUserIdAndFriendId(senderId, receiver.getId())) {
            throw new IllegalArgumentException("Already friends");
        }

        FriendRequest request = new FriendRequest();
        request.setSender(sender);
        request.setReceiver(receiver);
        request.setStatus("PENDING");
        request = friendRequestRepository.save(request);

        log.info("Friend request sent: {} -> {}", sender.getUsername(), receiver.getUsername());
        return request;
    }

    @Transactional
    public FriendRequest acceptRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getReceiver().getId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to accept this request");
        }
        if (!"PENDING".equals(request.getStatus())) {
            throw new IllegalArgumentException("Friend request is not pending");
        }

        request.setStatus("ACCEPTED");
        request = friendRequestRepository.save(request);

        Friendship friendship = new Friendship();
        friendship.setUser(request.getSender());
        friendship.setFriend(request.getReceiver());
        friendshipRepository.save(friendship);

        Friendship reverse = new Friendship();
        reverse.setUser(request.getReceiver());
        reverse.setFriend(request.getSender());
        friendshipRepository.save(reverse);

        log.info("Friend request accepted: {} -> {}",
                request.getSender().getUsername(), request.getReceiver().getUsername());
        return request;
    }

    @Transactional
    public void declineRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getReceiver().getId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to decline this request");
        }

        request.setStatus("DECLINED");
        friendRequestRepository.save(request);
        log.info("Friend request declined: {} -> {}",
                request.getSender().getUsername(), request.getReceiver().getUsername());
    }

    @Transactional
    public void cancelRequest(UUID requestId, UUID userId) {
        FriendRequest request = friendRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Friend request not found"));

        if (!request.getSender().getId().equals(userId)) {
            throw new IllegalArgumentException("Not authorized to cancel this request");
        }

        request.setStatus("CANCELLED");
        friendRequestRepository.save(request);
        log.info("Friend request cancelled: {} -> {}",
                request.getSender().getUsername(), request.getReceiver().getUsername());
    }

    public List<FriendRequest> getPendingRequests(UUID userId) {
        return friendRequestRepository.findByReceiverIdAndStatus(userId, "PENDING");
    }

    public List<FriendRequest> getSentRequests(UUID userId) {
        return friendRequestRepository.findBySenderId(userId);
    }
}
