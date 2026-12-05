package com.pscp.repository;

import com.pscp.entity.MessageReport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MessageReportRepository extends JpaRepository<MessageReport, UUID> {
    List<MessageReport> findByStatusOrderByCreatedAtDesc(String status);
    List<MessageReport> findByReporterIdOrderByCreatedAtDesc(UUID reporterId);
}
