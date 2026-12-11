package com.pscp.repository;

import com.pscp.entity.MeetingParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeetingParticipantRepository extends JpaRepository<MeetingParticipant, UUID> {
    List<MeetingParticipant> findByMeetingIdOrderByJoinedAtAsc(UUID meetingId);
    Optional<MeetingParticipant> findByMeetingIdAndUserId(UUID meetingId, UUID userId);
    Optional<MeetingParticipant> findByMeetingIdAndGuestId(UUID meetingId, String guestId);
    long countByMeetingIdAndLeftAtIsNull(UUID meetingId);
}
