package com.pscp.repository;

import com.pscp.entity.Friendship;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendshipRepository extends JpaRepository<Friendship, UUID> {
    List<Friendship> findByUserId(UUID userId);
    Optional<Friendship> findByUserIdAndFriendId(UUID userId, UUID friendId);
    boolean existsByUserIdAndFriendId(UUID userId, UUID friendId);
    void deleteByUserIdAndFriendId(UUID userId, UUID friendId);
}
