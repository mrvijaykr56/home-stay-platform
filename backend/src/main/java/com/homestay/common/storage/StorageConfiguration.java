package com.homestay.common.storage;

import com.homestay.common.config.AuthProperties;
import com.homestay.common.config.StorageProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

@Configuration
public class StorageConfiguration {

	@Bean
	public ObjectStorageAdapter objectStorageAdapter(
			StorageProperties props,
			AuthProperties authProperties,
			Environment environment) {
		if (props.isR2Configured()) {
			return new CloudflareR2StorageAdapter(props);
		}
		if (environment.acceptsProfiles(Profiles.of("dev"))) {
			return new DevSignedStorageAdapter(props, authProperties.getJwtSecret());
		}
		return new LocalStubStorageAdapter(props);
	}
}
