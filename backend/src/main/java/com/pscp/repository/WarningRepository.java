package com.pscp.repository;

import com.pscp.entity.Warning;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface WarningRepository extends JpaRepository<Warning, UUID> {
    List<Warning> findByUserIdAndGroupIdOrderByCreatedAtDesc(UUID userId, UUID groupId);
    List<Warning> findByUserIdOrderByCreatedAtDesc(UUID userId);
    List<Warning> findByGroupIdOrderByCreatedAtDesc(UUID groupId);
}
