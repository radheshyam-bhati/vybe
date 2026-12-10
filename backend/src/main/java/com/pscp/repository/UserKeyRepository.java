package com.pscp.repository;

import com.pscp.entity.UserKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserKeyRepository extends JpaRepository<UserKey, UUID> {

    @Query("SELECT k FROM UserKey k WHERE k.user.id = :userId")
    List<UserKey> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT k FROM UserKey k WHERE k.user.id = :userId AND k.device.id = :deviceId")
    List<UserKey> findByUserIdAndDeviceId(@Param("userId") UUID userId,
                                          @Param("deviceId") UUID deviceId);

    @Query("SELECT k FROM UserKey k WHERE k.device.id = :deviceId")
    Optional<UserKey> findByDeviceId(@Param("deviceId") UUID deviceId);
}
