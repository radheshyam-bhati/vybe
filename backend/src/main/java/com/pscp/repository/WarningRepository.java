package com.pscp.repository;

import com.pscp.entity.Warning;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface WarningRepository extends JpaRepository<Warning, UUID> {

    @Query("SELECT w FROM Warning w WHERE w.user.id = :userId AND w.group.id = :groupId ORDER BY w.createdAt DESC")
    List<Warning> findByUserIdAndGroupIdOrderByCreatedAtDesc(@Param("userId") UUID userId,
                                                             @Param("groupId") UUID groupId);

    @Query("SELECT w FROM Warning w WHERE w.user.id = :userId ORDER BY w.createdAt DESC")
    List<Warning> findByUserIdOrderByCreatedAtDesc(@Param("userId") UUID userId);

    @Query("SELECT w FROM Warning w WHERE w.group.id = :groupId ORDER BY w.createdAt DESC")
    List<Warning> findByGroupIdOrderByCreatedAtDesc(@Param("groupId") UUID groupId);
}
