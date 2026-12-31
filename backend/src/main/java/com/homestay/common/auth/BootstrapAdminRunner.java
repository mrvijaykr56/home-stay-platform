package com.homestay.common.auth;

import com.homestay.common.config.BootstrapAdminProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Optionally provisions an initial ADMIN user from environment variables in local dev setups.
 */
@Component
public class BootstrapAdminRunner implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(BootstrapAdminRunner.class);
	private final BootstrapAdminProperties props;
	private final UserRepository userRepository;
	private final PasswordEncoder passwordEncoder;

	public BootstrapAdminRunner(
			BootstrapAdminProperties props,
			UserRepository userRepository,
			PasswordEncoder passwordEncoder) {
		this.props = props;
		this.userRepository = userRepository;
		this.passwordEncoder = passwordEncoder;
	}

	@Override
	@Transactional
	public void run(ApplicationArguments args) {
		if (!props.isEnabled()) {
			return;
		}
		String normalizedPhone = AuthService.normalizePhone(props.getPhone());
		if (userRepository.findByPhone(normalizedPhone).isPresent()
				|| userRepository.findByEmailIgnoreCase(props.getEmail().trim()).isPresent()) {
			return;
		}
		UserEntity admin = new UserEntity();
		admin.setFullName("Platform Admin");
		admin.setPhone(normalizedPhone);
		admin.setEmail(props.getEmail().trim().toLowerCase());
		admin.setPasswordHash(passwordEncoder.encode(props.getPassword()));
		admin.setRole(UserRole.ADMIN);
		admin.setActive(true);
		userRepository.save(admin);
		log.info("Provisioned bootstrap ADMIN account from environment configuration");
	}
}
