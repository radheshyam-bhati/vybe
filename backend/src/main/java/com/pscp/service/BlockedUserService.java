package com.pscp.service;

import com.pscp.entity.BlockedUser;
import com.pscp.entity.User;
import com.pscp.repository.BlockedUserRepository;
import com.pscp.repository.FriendshipRepository;
import com.pscp.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class BlockedUserService {

    private static final Logger log = LoggerFactory.getLogger(BlockedUserService.class);

    private final BlockedUserRepository blockedUserRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;

    public BlockedUserService(BlockedUserRepository blockedUserRepository,
                              UserRepository userRepository,
                              FriendshipRepository friendshipRepository) {
        this.blockedUserRepository = blockedUserRepository;
        this.userRepository = userRepository;
        this.friendshipRepository = friendshipRepository;
    }

    @Transactional
    public BlockedUser blockUser(UUID blockerId, UUID blockedId) {
        if (blockerId.equals(blockedId)) {
            throw new IllegalArgumentException("Cannot block yourself");
        }

        if (blockedUserRepository.existsByBlockerIdAndBlockedId(blockerId, blockedId)) {
            throw new IllegalArgumentException("User already blocked");
        }

        User blocker = userRepository.findById(blockerId)
                .orElseThrow(() -> new IllegalArgumentException("Blocker not found"));
        User blocked = userRepository.findById(blockedId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        friendshipRepository.deleteByUserIdAndFriendId(blockerId, blockedId);
        friendshipRepository.deleteByUserIdAndFriendId(blockedId, blockerId);

        BlockedUser bu = new BlockedUser();
        bu.setBlocker(blocker);
        bu.setBlocked(blocked);
        bu = blockedUserRepository.save(bu);

        log.info("User blocked: {} blocked {}", blockerId, blockedId);
        return bu;
    }

    @Transactional
    public void unblockUser(UUID blockerId, UUID blockedId) {
        blockedUserRepository.deleteByBlockerIdAndBlockedId(blockerId, blockedId);
        log.info("User unblocked: {} unblocked {}", blockerId, blockedId);
    }

    public boolean isBlocked(UUID blockerId, UUID blockedId) {
        return blockedUserRepository.existsByBlockerIdAndBlockedId(blockerId, blockedId);
    }

    public List<BlockedUser> getBlockedUsers(UUID userId) {
        return blockedUserRepository.findByBlockerId(userId);
    }
}
