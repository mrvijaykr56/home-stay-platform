package com.homestay.common.security;

import com.homestay.common.exception.ProblemDetailsSupport;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class SecurityExceptionHandler implements AuthenticationEntryPoint, AccessDeniedHandler {

	private final ObjectMapper objectMapper;

	public SecurityExceptionHandler(ObjectMapper objectMapper) {
		this.objectMapper = objectMapper;
	}

	@Override
	public void commence(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException authException) throws IOException {
		writeError(response, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED",
				"Authentication is required to access this resource", request.getRequestURI());
	}

	@Override
	public void handle(HttpServletRequest request, HttpServletResponse response,
			AccessDeniedException accessDeniedException) throws IOException {
		writeError(response, HttpStatus.FORBIDDEN, "ACCESS_DENIED",
				"You do not have permission to access this resource", request.getRequestURI());
	}

	private void writeError(HttpServletResponse response, HttpStatus status, String code, String message, String path)
			throws IOException {
		response.setStatus(status.value());
		response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
		ProblemDetail pd = ProblemDetailsSupport.create(status, code, message, path, Map.of());
		objectMapper.writeValue(response.getOutputStream(), ProblemDetailsSupport.toFlatMap(pd));
	}
}
