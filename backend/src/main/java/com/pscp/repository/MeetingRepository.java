package com.pscp.repository;

import com.pscp.entity.Meeting;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MeetingRepository extends JpaRepository<Meeting, UUID> {
    List<Meeting> findByCreatorIdOrderByStartTimeDesc(UUID creatorId);
    List<Meeting> findByStatus(String status);
}
