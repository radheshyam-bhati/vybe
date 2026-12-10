package com.pscp.repository;

import com.pscp.entity.MfaTrustedDevice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MfaTrustedDeviceRepository extends JpaRepository<MfaTrustedDevice, UUID> {

    @Query("SELECT d FROM MfaTrustedDevice d WHERE d.user.id = :userId")
    List<MfaTrustedDevice> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT d FROM MfaTrustedDevice d WHERE d.user.id = :userId AND d.device.id = :deviceId")
    Optional<MfaTrustedDevice> findByUserIdAndDeviceId(@Param("userId") UUID userId,
                                                       @Param("deviceId") UUID deviceId);

    @Modifying
    @Query("DELETE FROM MfaTrustedDevice d WHERE d.user.id = :userId AND d.device.id = :deviceId")
    void deleteByUserIdAndDeviceId(@Param("userId") UUID userId, @Param("deviceId") UUID deviceId);

    @Modifying
    @Query("DELETE FROM MfaTrustedDevice d WHERE d.user.id = :userId")
    void deleteByUserId(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM MfaTrustedDevice d WHERE d.trustedUntil < CURRENT_TIMESTAMP")
    void deleteExpiredDevices();
}
