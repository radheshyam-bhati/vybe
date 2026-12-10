package com.pscp.repository;

import com.pscp.entity.UserSetting;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserSettingRepository extends JpaRepository<UserSetting, UUID> {

    @Query("SELECT s FROM UserSetting s WHERE s.user.id = :userId")
    Optional<UserSetting> findByUserId(@Param("userId") UUID userId);
}
