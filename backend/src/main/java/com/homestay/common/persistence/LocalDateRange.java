package com.homestay.common.persistence;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.Objects;

/**
 * Half-open date range [startInclusive, endExclusive) corresponding to PostgreSQL DATERANGE '[check_in, check_out)'.
 */
public record LocalDateRange(LocalDate startInclusive, LocalDate endExclusive) implements Serializable {

	public LocalDateRange {
		Objects.requireNonNull(startInclusive, "startInclusive must not be null");
		Objects.requireNonNull(endExclusive, "endExclusive must not be null");
		if (!endExclusive.isAfter(startInclusive)) {
			throw new IllegalArgumentException("endExclusive must be strictly after startInclusive");
		}
	}

	public static LocalDateRange parse(String pgRangeLiteral) {
		if (pgRangeLiteral == null || pgRangeLiteral.isBlank()) {
			return null;
		}
		String trimmed = pgRangeLiteral.trim();
		if (trimmed.length() < 5) {
			throw new IllegalArgumentException("Invalid PostgreSQL daterange literal: " + pgRangeLiteral);
		}
		char lowerBound = trimmed.charAt(0);
		char upperBound = trimmed.charAt(trimmed.length() - 1);
		if ((lowerBound != '[' && lowerBound != '(') || (upperBound != ']' && upperBound != ')')) {
			throw new IllegalArgumentException("Invalid PostgreSQL daterange bounds: " + pgRangeLiteral);
		}
		String[] parts = trimmed.substring(1, trimmed.length() - 1).split(",", -1);
		if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank()) {
			throw new IllegalArgumentException("Invalid PostgreSQL daterange literal: " + pgRangeLiteral);
		}
		LocalDate start = LocalDate.parse(parts[0].trim());
		if (lowerBound == '(') {
			start = start.plusDays(1);
		}
		LocalDate end = LocalDate.parse(parts[1].trim());
		if (upperBound == ']') {
			end = end.plusDays(1);
		}
		return new LocalDateRange(start, end);
	}

	public String toPgLiteral() {
		return "[" + startInclusive + "," + endExclusive + ")";
	}
}
