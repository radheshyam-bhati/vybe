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

    @Query("SELECT cp FROM CallParticipant cp WHERE cp.callSession.id = :callSessionId")
    List<CallParticipant> findByCallSessionId(@Param("callSessionId") UUID callSessionId);

    @Query("SELECT cp FROM CallParticipant cp WHERE cp.callSession.id = :callSessionId AND cp.user.id = :userId")
    Optional<CallParticipant> findByCallSessionIdAndUserId(@Param("callSessionId") UUID callSessionId,
                                                           @Param("userId") UUID userId);

    @Query("SELECT cp FROM CallParticipant cp WHERE cp.user.id = :userId")
    List<CallParticipant> findByUserId(@Param("userId") UUID userId);
}
