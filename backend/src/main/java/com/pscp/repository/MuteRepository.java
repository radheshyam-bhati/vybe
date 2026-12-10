package com.pscp.repository;

import com.pscp.entity.Mute;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MuteRepository extends JpaRepository<Mute, UUID> {

    @Query("SELECT m FROM Mute m WHERE m.user.id = :userId AND m.group.id = :groupId")
    Optional<Mute> findByUserIdAndGroupId(@Param("userId") UUID userId, @Param("groupId") UUID groupId);

    @Query("SELECT m FROM Mute m WHERE m.group.id = :groupId ORDER BY m.createdAt DESC")
    List<Mute> findByGroupIdOrderByCreatedAtDesc(@Param("groupId") UUID groupId);

    @Query("SELECT m FROM Mute m WHERE m.expiresAt < :now AND m.user.id = :userId")
    List<Mute> findByExpiresAtBeforeAndUserId(@Param("now") Instant now, @Param("userId") UUID userId);

    @Query("SELECT m FROM Mute m WHERE m.expiresAt > :now AND m.user.id = :userId AND m.group.id = :groupId")
    List<Mute> findByExpiresAtAfterAndUserIdAndGroupId(@Param("now") Instant now,
                                                       @Param("userId") UUID userId,
                                                       @Param("groupId") UUID groupId);
}
