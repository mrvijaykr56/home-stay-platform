package com.homestay.common.security;

import com.homestay.common.audit.SecurityEventLogger;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

	private static final String BEARER_PREFIX = "Bearer ";
	private final JwtTokenProvider jwtTokenProvider;
	private final SecurityEventLogger securityEventLogger;

	public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider) {
		this(jwtTokenProvider, new SecurityEventLogger());
	}

	@Autowired
	public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider, SecurityEventLogger securityEventLogger) {
		this.jwtTokenProvider = jwtTokenProvider;
		this.securityEventLogger = securityEventLogger;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		if (header != null && header.length() > BEARER_PREFIX.length()
				&& header.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
			String token = header.substring(BEARER_PREFIX.length()).trim();
			if (!token.isEmpty()) {
				try {
					AuthenticatedUser principal = jwtTokenProvider.parseAccessToken(token);
					var authorities = List.of(new SimpleGrantedAuthority("ROLE_" + principal.role().name()));
					var authentication = new UsernamePasswordAuthenticationToken(principal, null, authorities);
					authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
					SecurityContextHolder.getContext().setAuthentication(authentication);
				}
				catch (RuntimeException ex) {
					SecurityContextHolder.clearContext();
					securityEventLogger.logEvent("INVALID_BEARER_TOKEN", request.getRequestURI(), "bearer",
							ex.getClass().getSimpleName());
				}
			}
		}
		filterChain.doFilter(request, response);
	}
}
