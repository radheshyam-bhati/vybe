package com.pscp.repository;

import com.pscp.entity.Friendship;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FriendshipRepository extends JpaRepository<Friendship, UUID> {

    Optional<Friendship> findByUser1IdAndUser2Id(@Param("user1Id") UUID user1Id, @Param("user2Id") UUID user2Id);

    @Query("SELECT f FROM Friendship f WHERE f.user1Id = :userId OR f.user2Id = :userId")
    List<Friendship> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT f.user1Id FROM Friendship f WHERE f.user2Id = :userId UNION SELECT f.user2Id FROM Friendship f WHERE f.user1Id = :userId")
    List<UUID> findFriendIds(@Param("userId") UUID userId);

    boolean existsByUser1IdAndUser2Id(UUID user1Id, UUID user2Id);
}