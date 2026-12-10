package com.pscp.repository;

import com.pscp.entity.Invitation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface InvitationRepository extends JpaRepository<Invitation, UUID> {

    Optional<Invitation> findByToken(String token);

    List<Invitation> findByInviterIdOrderByCreatedAtDesc(UUID inviterId);

    Optional<Invitation> findByInviterIdAndRecipientEmailIgnoreCaseAndStatus(
            UUID inviterId, String recipientEmail, String status);

    List<Invitation> findByRecipientEmailIgnoreCaseAndStatus(String recipientEmail, String status);

    long countByInviterIdAndStatus(UUID inviterId, String status);
}
