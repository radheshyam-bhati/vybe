package com.pscp.repository;

import com.pscp.entity.BackupCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BackupCodeRepository extends JpaRepository<BackupCode, UUID> {

    List<BackupCode> findByUserIdAndUsedFalse(UUID userId);

    Optional<BackupCode> findByCodeHash(String codeHash);

    void deleteByUserId(UUID userId);
}