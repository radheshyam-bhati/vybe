package com.pscp.repository;

import com.pscp.entity.MessageReport;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MessageReportRepository extends JpaRepository<MessageReport, UUID> {
    List<MessageReport> findByStatusOrderByCreatedAtDesc(String status);

    Page<MessageReport> findByStatus(String status, Pageable pageable);

    @Query("SELECT mr FROM MessageReport mr WHERE mr.reporter.id = :reporterId ORDER BY mr.createdAt DESC")
    List<MessageReport> findByReporterIdOrderByCreatedAtDesc(@Param("reporterId") UUID reporterId);
}
