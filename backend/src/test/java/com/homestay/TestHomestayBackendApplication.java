package com.homestay;

import org.springframework.boot.SpringApplication;

public class TestHomestayBackendApplication {

	public static void main(String[] args) {
		SpringApplication.from(HomestayBackendApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
