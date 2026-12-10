package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "reports")
public class Report {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reporter_id", nullable = false)
    private User reporter;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reported_user_id", nullable = false)
    private User reportedUser;

    @Column(nullable = false, length = 50)
    private String reasonCategory;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(nullable = false, length = 20)
    private String status = "PENDING";

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private Admin reviewedBy;

    private Instant reviewedAt;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public User getReporter() { return reporter; }
    public void setReporter(User reporter) { this.reporter = reporter; }
    public User getReportedUser() { return reportedUser; }
    public void setReportedUser(User reportedUser) { this.reportedUser = reportedUser; }
    public String getReasonCategory() { return reasonCategory; }
    public void setReasonCategory(String reasonCategory) { this.reasonCategory = reasonCategory; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Admin getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(Admin reviewedBy) { this.reviewedBy = reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(Instant reviewedAt) { this.reviewedAt = reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }

    // Aliases/UUID convenience accessors used by the service layer.
    public String getReason() { return reasonCategory; }
    public void setReason(String reason) { this.reasonCategory = reason; }
    public UUID getReporterId() { return reporter != null ? reporter.getId() : null; }
    public void setReporterId(UUID reporterId) {
        if (reporterId == null) { this.reporter = null; return; }
        User u = new User();
        u.setId(reporterId);
        this.reporter = u;
    }
    public UUID getReportedId() { return reportedUser != null ? reportedUser.getId() : null; }
    public void setReportedId(UUID reportedId) {
        if (reportedId == null) { this.reportedUser = null; return; }
        User u = new User();
        u.setId(reportedId);
        this.reportedUser = u;
    }
    public UUID getReviewedById() { return reviewedBy != null ? reviewedBy.getId() : null; }
    public void setReviewedBy(UUID reviewedById) {
        if (reviewedById == null) { this.reviewedBy = null; return; }
        Admin a = new Admin();
        a.setId(reviewedById);
        this.reviewedBy = a;
    }
}
