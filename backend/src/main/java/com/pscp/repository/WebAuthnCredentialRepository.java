package com.pscp.repository;

import com.pscp.entity.WebAuthnCredential;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface WebAuthnCredentialRepository extends JpaRepository<WebAuthnCredential, UUID> {

    List<WebAuthnCredential> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<WebAuthnCredential> findByCredentialId(byte[] credentialId);

    boolean existsByCredentialId(byte[] credentialId);

    void deleteByIdAndUserId(UUID id, UUID userId);

    void deleteByUserId(UUID userId);
}
