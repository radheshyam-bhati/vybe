package com.pscp.repository;

import com.pscp.entity.Device;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface DeviceRepository extends JpaRepository<Device, UUID> {

    @Query("SELECT d FROM Device d WHERE d.user.id = :userId")
    List<Device> findByUserId(@Param("userId") UUID userId);

    @Query("SELECT d FROM Device d WHERE d.user.id = :userId ORDER BY d.createdAt DESC")
    List<Device> findByUserIdOrderByCreatedAtDesc(@Param("userId") UUID userId);

    Optional<Device> findByDeviceUuid(String deviceUuid);

    @Modifying
    @Query("DELETE FROM Device d WHERE d.user.id = :userId AND d.deviceUuid = :deviceUuid")
    void deleteByUserIdAndDeviceUuid(@Param("userId") UUID userId, @Param("deviceUuid") String deviceUuid);
}
