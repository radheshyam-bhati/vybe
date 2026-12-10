package com.pscp.repository;

import com.pscp.entity.Admin;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface AdminRepository extends JpaRepository<Admin, UUID> {

    Optional<Admin> findByUserEmail(String email);

    @Query("SELECT a FROM Admin a WHERE a.user.id = :userId")
    Optional<Admin> findByUserId(@Param("userId") UUID userId);

    boolean existsByUserEmail(String email);
}
