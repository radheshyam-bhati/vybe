package com.pscp.repository;

import com.pscp.entity.CallParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CallParticipantRepository extends JpaRepository<CallParticipant, UUID> {

    List<CallParticipant> findByCallSessionId(UUID callSessionId);

    Optional<CallParticipant> findByCallSessionIdAndUserId(@Param("callSessionId") UUID callSessionId, @Param("userId") UUID userId);

    List<CallParticipant> findByUserId(UUID userId);
}