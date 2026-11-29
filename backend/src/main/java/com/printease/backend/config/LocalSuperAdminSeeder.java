package com.printease.backend.config;

import com.printease.backend.entity.User;
import com.printease.backend.entity.enums.Role;
import com.printease.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds a single local SUPER_ADMIN account from SEED_SUPER_ADMIN_* env vars
 * when running under the 'local' profile.
 */
@Component
@Profile("local")
@RequiredArgsConstructor
@Slf4j
public class LocalSuperAdminSeeder implements ApplicationRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${SEED_SUPER_ADMIN_EMAIL:}")
    private String email;

    @Value("${SEED_SUPER_ADMIN_PASSWORD:}")
    private String password;

    @Value("${SEED_SUPER_ADMIN_NAME:Super Admin}")
    private String name;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (email == null || email.isBlank() || password == null || password.isBlank()) {
            log.info("Local super-admin seeding skipped: SEED_SUPER_ADMIN_EMAIL or SEED_SUPER_ADMIN_PASSWORD is blank.");
            return;
        }

        String normalizedEmail = email.trim();
        if (userRepository.existsByRole(Role.SUPER_ADMIN)) {
            log.info("SUPER_ADMIN account already exists; skipping local seed.");
            return;
        }

        if (userRepository.findByEmailIgnoreCase(normalizedEmail).isPresent()) {
            log.warn("User with email {} already exists; skipping local SUPER_ADMIN seed.", normalizedEmail);
            return;
        }

        String displayName = (name == null || name.isBlank()) ? "Super Admin" : name.trim();
        User superAdmin = User.builder()
                .name(displayName)
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(password))
                .role(Role.SUPER_ADMIN)
                .isActive(true)
                .build();

        userRepository.save(superAdmin);
        log.info("Seeded local SUPER_ADMIN account for email={}", normalizedEmail);
    }
}

