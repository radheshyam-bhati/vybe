package com.pscp.repository;

import com.pscp.entity.Friendship;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendshipRepository extends JpaRepository<Friendship, UUID> {

    @Query("SELECT f FROM Friendship f WHERE f.user.id = :user1Id AND f.friend.id = :user2Id")
    Optional<Friendship> findByUser1IdAndUser2Id(@Param("user1Id") UUID user1Id,
                                                 @Param("user2Id") UUID user2Id);

    @Query("SELECT f FROM Friendship f WHERE f.user.id = :userId AND f.friend.id = :friendId")
    Optional<Friendship> findByUserIdAndFriendId(@Param("userId") UUID userId,
                                                 @Param("friendId") UUID friendId);

    @Query("SELECT f FROM Friendship f WHERE f.user.id = :userId OR f.friend.id = :userId")
    List<Friendship> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT f.user.id FROM Friendship f WHERE f.friend.id = :userId UNION SELECT f.friend.id FROM Friendship f WHERE f.user.id = :userId")
    List<UUID> findFriendIds(@Param("userId") UUID userId);

    @Query("SELECT COUNT(f) > 0 FROM Friendship f WHERE f.user.id = :user1Id AND f.friend.id = :user2Id")
    boolean existsByUser1IdAndUser2Id(@Param("user1Id") UUID user1Id, @Param("user2Id") UUID user2Id);

    @Query("SELECT COUNT(f) > 0 FROM Friendship f WHERE f.user.id = :userId AND f.friend.id = :friendId")
    boolean existsByUserIdAndFriendId(@Param("userId") UUID userId, @Param("friendId") UUID friendId);

    @Modifying
    @Query("DELETE FROM Friendship f WHERE f.user.id = :userId AND f.friend.id = :friendId")
    void deleteByUserIdAndFriendId(@Param("userId") UUID userId, @Param("friendId") UUID friendId);
}
