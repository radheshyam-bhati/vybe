package com.pscp.service;

import com.pscp.entity.Friendship;
import com.pscp.repository.FriendshipRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class FriendshipService {

    private static final Logger log = LoggerFactory.getLogger(FriendshipService.class);

    private final FriendshipRepository friendshipRepository;

    public FriendshipService(FriendshipRepository friendshipRepository) {
        this.friendshipRepository = friendshipRepository;
    }

    public List<Friendship> getFriends(UUID userId) {
        return friendshipRepository.findByUserId(userId);
    }

    @Transactional
    public void removeFriend(UUID userId, UUID friendId) {
        friendshipRepository.deleteByUserIdAndFriendId(userId, friendId);
        friendshipRepository.deleteByUserIdAndFriendId(friendId, userId);
        log.info("Friendship removed: {} <-> {}", userId, friendId);
    }

    public boolean areFriends(UUID userId1, UUID userId2) {
        return friendshipRepository.existsByUserIdAndFriendId(userId1, userId2);
    }

    @Transactional
    public Friendship updateNickname(UUID userId, UUID friendId, String nickname) {
        var friendship = friendshipRepository.findByUserIdAndFriendId(userId, friendId)
                .orElseThrow(() -> new IllegalArgumentException("Friendship not found"));
        friendship.setNickname(nickname != null ? nickname.trim() : null);
        friendship = friendshipRepository.save(friendship);
        log.info("Nickname updated: user={} friend={} nickname={}", userId, friendId, nickname);
        return friendship;
    }
}
