package com.pscp.repository;

import com.pscp.entity.BackupCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BackupCodeRepository extends JpaRepository<BackupCode, UUID> {

    @Query("SELECT b FROM BackupCode b WHERE b.user.id = :userId AND b.used = false")
    List<BackupCode> findByUserIdAndUsedFalse(@Param("userId") UUID userId);

    Optional<BackupCode> findByCodeHash(String codeHash);

    @Query("SELECT COUNT(b) FROM BackupCode b WHERE b.user.id = :userId AND b.used = false")
    long countByUserIdAndUsedFalse(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM BackupCode b WHERE b.user.id = :userId")
    void deleteByUserId(@Param("userId") UUID userId);
}
