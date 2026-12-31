package com.homestay.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ConflictException;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.exception.GlobalExceptionHandler;
import com.homestay.common.exception.ProblemDetailsSupport;
import com.homestay.common.exception.RateLimitExceededException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.common.exception.UnauthorizedException;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Types;
import java.time.LocalDate;
import org.apache.tomcat.util.http.InvalidParameterException;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

class CommonPersistenceAndExceptionTest {

	@Test
	void localDateRangeParsesAndFormatsHalfOpenRanges() {
		LocalDate start = LocalDate.of(2027, 4, 10);
		LocalDate end = LocalDate.of(2027, 4, 12);
		LocalDateRange range = new LocalDateRange(start, end);
		assertThat(range.toPgLiteral()).isEqualTo("[2027-04-10,2027-04-12)");

		assertThat(LocalDateRange.parse(null)).isNull();
		assertThat(LocalDateRange.parse("   ")).isNull();
		assertThat(LocalDateRange.parse("[2027-04-10,2027-04-12)")).isEqualTo(range);
		assertThat(LocalDateRange.parse("(2027-04-09,2027-04-11]")).isEqualTo(range);

		assertThatThrownBy(() -> new LocalDateRange(end, start))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> LocalDateRange.parse("bad"))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> LocalDateRange.parse("[2027-04-10]"))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void postgreSqlDateRangeUserTypeHandlesAllJdbcCallbacks() throws Exception {
		PostgreSqlDateRangeUserType type = new PostgreSqlDateRangeUserType();
		LocalDateRange r1 = new LocalDateRange(LocalDate.of(2027, 5, 1), LocalDate.of(2027, 5, 3));

		assertThat(type.getSqlType()).isEqualTo(Types.OTHER);
		assertThat(type.returnedClass()).isEqualTo(LocalDateRange.class);
		assertThat(type.equals(r1, r1)).isTrue();
		assertThat(type.equals(r1, null)).isFalse();
		assertThat(type.hashCode(r1)).isEqualTo(r1.hashCode());
		assertThat(type.deepCopy(r1)).isEqualTo(r1);
		assertThat(type.isMutable()).isFalse();
		assertThat(type.disassemble(r1)).isEqualTo(r1);
		assertThat(type.assemble(r1, null)).isEqualTo(r1);

		ResultSet rs = mock(ResultSet.class);
		when(rs.getString(1)).thenReturn("[2027-05-01,2027-05-03)");
		when(rs.wasNull()).thenReturn(false);
		assertThat(type.nullSafeGet(rs, 1, null)).isEqualTo(r1);

		when(rs.wasNull()).thenReturn(true);
		assertThat(type.nullSafeGet(rs, 1, null)).isNull();

		PreparedStatement st = mock(PreparedStatement.class);
		type.nullSafeSet(st, null, 1, (org.hibernate.type.descriptor.WrapperOptions) null);
		verify(st).setNull(1, Types.OTHER);
		type.nullSafeSet(st, r1, 2, (org.hibernate.type.descriptor.WrapperOptions) null);
		verify(st).setObject(2, "[2027-05-01,2027-05-03)", Types.OTHER);
	}

	@Test
	void globalExceptionHandlerMapsAllExceptionTypes() {
		GlobalExceptionHandler handler = new GlobalExceptionHandler();
		HttpServletRequest req = mock(HttpServletRequest.class);
		when(req.getRequestURI()).thenReturn("/api/v1/test");

		assertThat(handler.handleApiException(new BadRequestException("BAD", "bad"), req).getStatusCode())
				.isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(handler.handleApiException(new ConflictException("DUP", "dup"), req).getStatusCode())
				.isEqualTo(HttpStatus.CONFLICT);
		assertThat(handler.handleApiException(new ForbiddenException("NO", "no"), req).getStatusCode())
				.isEqualTo(HttpStatus.FORBIDDEN);
		assertThat(handler.handleApiException(new UnauthorizedException("UNAUTH", "unauth"), req).getStatusCode())
				.isEqualTo(HttpStatus.UNAUTHORIZED);
		assertThat(handler.handleApiException(new ResourceNotFoundException("NF", "nf"), req).getStatusCode())
				.isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(new RateLimitExceededException("RL", "rl").getRetryAfterSeconds()).isEqualTo(600L);
		ResponseEntity<ProblemDetail> rlRes = handler.handleRateLimit(
				new RateLimitExceededException("RL", "rl", 120L), req);
		assertThat(rlRes.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
		assertThat(rlRes.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(rlRes.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("120");
		assertThat(rlRes.getBody().getProperties()).containsEntry("code", "RL");

		BeanPropertyBindingResult br = new BeanPropertyBindingResult(new Object(), "req");
		br.addError(new FieldError("req", "city", "must not be blank"));
		MethodArgumentNotValidException valEx = new MethodArgumentNotValidException(mock(MethodParameter.class), br);
		ResponseEntity<ProblemDetail> valRes = handler.handleValidation(valEx, req);
		assertThat(valRes.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(valRes.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(valRes.getBody().getDetail()).isEqualTo("Validation failed");
		@SuppressWarnings("unchecked")
		java.util.Map<String, String> fieldErrors =
				(java.util.Map<String, String>) valRes.getBody().getProperties().get("fieldErrors");
		assertThat(fieldErrors).containsEntry("city", "must not be blank");

		ProblemDetail weirdPathPd = ProblemDetailsSupport.create(
				HttpStatus.BAD_REQUEST, " ", "bad", "http://bad path with spaces", null);
		assertThat(weirdPathPd.getProperties()).containsEntry("code", "ERROR");
		assertThat(weirdPathPd.getInstance().toString()).isEqualTo("/");
		assertThat(ProblemDetailsSupport.toFlatMap(weirdPathPd)).containsKey("status");

		assertThat(handler.handleMalformedRequest(new RuntimeException("malformed"), req).getStatusCode())
				.isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(handler.handleAccessDenied(new AccessDeniedException("denied"), req).getStatusCode())
				.isEqualTo(HttpStatus.FORBIDDEN);
		assertThat(handler.handleDataIntegrity(new DataIntegrityViolationException("dup"), req).getStatusCode())
				.isEqualTo(HttpStatus.CONFLICT);
	}

	@Test
	void globalExceptionHandlerMapsTomcatInvalidParameterTo400_ISS075() throws Exception {
		MockMvc mvc = MockMvcBuilders.standaloneSetup(new ThrowingParamProbeController())
				.setControllerAdvice(new GlobalExceptionHandler())
				.build();
		mvc.perform(MockMvcRequestBuilders.get("/probe/invalid-param"))
				.andExpect(MockMvcResultMatchers.status().isBadRequest())
				.andExpect(MockMvcResultMatchers.jsonPath("$.code").value("MALFORMED_REQUEST"));
	}

	@RestController
	private static final class ThrowingParamProbeController {
		@GetMapping("/probe/invalid-param")
		String fail() {
			throw new InvalidParameterException("Invalid chunk starting at byte [16] with a value of [=] ignored");
		}
	}
}
