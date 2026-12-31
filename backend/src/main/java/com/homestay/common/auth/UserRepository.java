package com.homestay.common.auth;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<UserEntity, UUID> {

	Optional<UserEntity> findByPhone(String phone);

	Optional<UserEntity> findByEmailIgnoreCase(String email);

	boolean existsByPhone(String phone);
}
