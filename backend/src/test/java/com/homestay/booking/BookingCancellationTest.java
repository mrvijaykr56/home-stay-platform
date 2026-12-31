package com.homestay.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import com.homestay.booking.service.BookingCancellationService;

class BookingCancellationTest {

	@Test
	void resolvesStandardCancellationTiers() {
		assertThat(BookingCancellationService.resolveTier(15).code()).isEqualTo("FULL_GT_14D");
		assertThat(BookingCancellationService.resolveTier(15).ratio()).isEqualByComparingTo("1.00");

		assertThat(BookingCancellationService.resolveTier(14).code()).isEqualTo("HALF_7_TO_14D");
		assertThat(BookingCancellationService.resolveTier(7).code()).isEqualTo("HALF_7_TO_14D");
		assertThat(BookingCancellationService.resolveTier(7).ratio()).isEqualByComparingTo("0.50");

		assertThat(BookingCancellationService.resolveTier(6).code()).isEqualTo("NONE_LT_7D");
		assertThat(BookingCancellationService.resolveTier(6).ratio()).isEqualByComparingTo("0.00");
	}

	@Test
	void resolvesIndianFinancialYearBoundaries() {
		assertThat(com.homestay.finance.service.FinanceLedgerService.resolveIndianFinancialYear(LocalDate.of(2026, 4, 1)))
				.isEqualTo("2026-27");
		assertThat(com.homestay.finance.service.FinanceLedgerService.resolveIndianFinancialYear(LocalDate.of(2027, 3, 31)))
				.isEqualTo("2026-27");
		assertThat(com.homestay.finance.service.FinanceLedgerService.resolveIndianFinancialYear(LocalDate.of(2027, 4, 1)))
				.isEqualTo("2027-28");
	}
}
