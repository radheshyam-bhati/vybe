package com.pscp.repository;

import com.pscp.entity.Report;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ReportRepository extends JpaRepository<Report, UUID> {

    Page<Report> findByStatusOrderByCreatedAtDesc(String status, Pageable pageable);

    Page<Report> findByStatus(String status, Pageable pageable);

    List<Report> findByStatus(String status);

    @Query("SELECT r FROM Report r WHERE r.reporter.id = :reporterId")
    List<Report> findByReporterId(@Param("reporterId") UUID reporterId);

    @Query("SELECT r FROM Report r WHERE r.reportedUser.id = :reportedId")
    List<Report> findByReportedId(@Param("reportedId") UUID reportedId);

    @Query("SELECT r FROM Report r WHERE r.id = :id AND r.reporter.id = :reporterId")
    Optional<Report> findByIdAndReporterId(@Param("id") UUID id, @Param("reporterId") UUID reporterId);

    @Query("SELECT r FROM Report r WHERE r.status = 'PENDING' ORDER BY r.createdAt ASC")
    List<Report> findPendingReports();

    long countByStatus(String status);
}
