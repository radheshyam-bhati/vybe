package com.pscp.repository;

import com.pscp.entity.BlockedUser;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BlockedUserRepository extends JpaRepository<BlockedUser, UUID> {

    @Query("SELECT bu FROM BlockedUser bu WHERE bu.blocker.id = :blockerId AND bu.blocked.id = :blockedId")
    Optional<BlockedUser> findByBlockerIdAndBlockedId(@Param("blockerId") UUID blockerId,
                                                      @Param("blockedId") UUID blockedId);

    @Query("SELECT bu FROM BlockedUser bu WHERE bu.blocker.id = :blockerId")
    List<BlockedUser> findByBlockerId(@Param("blockerId") UUID blockerId);

    @Query("SELECT bu FROM BlockedUser bu WHERE bu.blocked.id = :blockedId")
    List<BlockedUser> findByBlockedId(@Param("blockedId") UUID blockedId);

    @Query("SELECT COUNT(bu) > 0 FROM BlockedUser bu WHERE bu.blocker.id = :blockerId AND bu.blocked.id = :blockedId")
    boolean existsByBlockerIdAndBlockedId(@Param("blockerId") UUID blockerId,
                                          @Param("blockedId") UUID blockedId);

    @Modifying
    @Query("DELETE FROM BlockedUser bu WHERE bu.blocker.id = :blockerId AND bu.blocked.id = :blockedId")
    void deleteByBlockerIdAndBlockedId(@Param("blockerId") UUID blockerId,
                                       @Param("blockedId") UUID blockedId);

    @Query("SELECT bu.blocked.id FROM BlockedUser bu WHERE bu.blocker.id = :userId")
    List<UUID> findBlockedIds(@Param("userId") UUID userId);

    @Query("SELECT bu.blocker.id FROM BlockedUser bu WHERE bu.blocked.id = :userId")
    List<UUID> findBlockerIds(@Param("userId") UUID userId);
}
