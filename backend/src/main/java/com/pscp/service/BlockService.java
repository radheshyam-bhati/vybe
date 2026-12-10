package com.pscp.service;

import com.pscp.entity.BlockedUser;
import com.pscp.repository.BlockedUserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class BlockService {

    private final BlockedUserRepository blockedUserRepository;

    public BlockService(BlockedUserRepository blockedUserRepository) {
        this.blockedUserRepository = blockedUserRepository;
    }

    public void blockUser(UUID blockerId, UUID blockedId) {
        if (blockerId.equals(blockedId)) {
            throw new IllegalArgumentException("Cannot block yourself");
        }

        if (blockedUserRepository.findByBlockerIdAndBlockedId(blockerId, blockedId).isPresent()) {
            throw new IllegalArgumentException("User already blocked");
        }

        BlockedUser blocked = new BlockedUser();
        blocked.setBlockerId(blockerId);
        blocked.setBlockedId(blockedId);
        blockedUserRepository.save(blocked);
    }

    public void unblockUser(UUID blockerId, UUID blockedId) {
        blockedUserRepository.findByBlockerIdAndBlockedId(blockerId, blockedId)
                .ifPresent(blockedUserRepository::delete);
    }

    public List<UUID> getBlockedUserIds(UUID userId) {
        return blockedUserRepository.findByBlockerId(userId)
                .stream()
                .map(b -> b.getBlockedId())
                .toList();
    }

    public List<UUID> getBlockerIds(UUID userId) {
        return blockedUserRepository.findByBlockedId(userId)
                .stream()
                .map(b -> b.getBlockerId())
                .toList();
    }

    public boolean isBlocked(UUID blockerId, UUID blockedId) {
        return blockedUserRepository.findByBlockerIdAndBlockedId(blockerId, blockedId).isPresent();
    }

    public boolean isBlockedBy(UUID userId, UUID otherId) {
        return isBlocked(otherId, userId);
    }

    public boolean isMutuallyBlocked(UUID userId1, UUID userId2) {
        return isBlocked(userId1, userId2) && isBlocked(userId2, userId1);
    }
}