package com.homestay.common.storage;

import com.homestay.common.config.StorageProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class StorageConfiguration {

	@Bean
	public ObjectStorageAdapter objectStorageAdapter(StorageProperties props) {
		if (props.isR2Configured()) {
			return new CloudflareR2StorageAdapter(props);
		}
		return new LocalStubStorageAdapter(props);
	}
}
