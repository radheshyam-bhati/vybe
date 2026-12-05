package com.pscp.repository;

import com.pscp.entity.BlockedUser;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BlockedUserRepository extends JpaRepository<BlockedUser, UUID> {

    Optional<BlockedUser> findByBlockerIdAndBlockedId(@Param("blockerId") UUID blockerId, @Param("blockedId") UUID blockedId);

    List<BlockedUser> findByBlockerId(UUID blockerId);

    List<BlockedUser> findByBlockedId(UUID blockedId);

    @Query("SELECT bu.blockedId FROM BlockedUser bu WHERE bu.blockerId = :userId")
    List<UUID> findBlockedIds(@Param("userId") UUID userId);

    @Query("SELECT bu.blockerId FROM BlockedUser bu WHERE bu.blockedId = :userId")
    List<UUID> findBlockerIds(@Param("userId") UUID userId);
}