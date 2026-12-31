package com.homestay.finance;

import static org.assertj.core.api.Assertions.assertThat;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.catalog.entity.PropertyEntity;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import com.homestay.finance.dto.EcoLedgerBreakdown;
import com.homestay.finance.service.EcoFinanceCalculator;
import com.homestay.finance.service.OwnerPayoutService;

class EcoFinanceCalculatorTest {

	private final EcoFinanceCalculator calculator = new EcoFinanceCalculator();

	@Test
	void computesSection95ForUnregisteredOwnerExcludingSecurityDeposit() {
		PropertyEntity prop = new PropertyEntity();
		prop.setGstRegistered(false);
		prop.setCommissionPct(new BigDecimal("25.00"));

		BookingEntity booking = new BookingEntity();
		booking.setBaseTariff(new BigDecimal("20000.00"));
		booking.setExtraGuestTotal(new BigDecimal("2000.00"));
		booking.setMealTotal(new BigDecimal("4000.00"));
		booking.setDiscountAmount(new BigDecimal("2600.00")); // 10% across 26000 -> 2200 room, 400 meal
		booking.setGstAmount(new BigDecimal("4212.00"));
		booking.setSecurityDeposit(new BigDecimal("10000.00"));

		EcoLedgerBreakdown eco = calculator.calculateForConfirmedBooking(booking, prop);

		assertThat(eco.grossTariff()).isEqualByComparingTo("19800.00");
		assertThat(eco.mealRevenue()).isEqualByComparingTo("3600.00");
		// 25% of 19800 = 4950.00; 18% GST on commission = 891.00
		assertThat(eco.platformCommission()).isEqualByComparingTo("4950.00");
		assertThat(eco.gstOnCommission()).isEqualByComparingTo("891.00");
		assertThat(eco.tcsDeducted()).isEqualByComparingTo("0.00");
		// 19800 + 3600 - 4950 - 891 = 17559.00 (deposit excluded completely)
		assertThat(eco.netOwnerPayout()).isEqualByComparingTo("17559.00");
	}

	@Test
	void computesSection52WithHalfPercentTcsAndGstPassThrough() {
		PropertyEntity prop = new PropertyEntity();
		prop.setGstRegistered(true);
		prop.setCommissionPct(new BigDecimal("20.00"));

		BookingEntity booking = new BookingEntity();
		booking.setBaseTariff(new BigDecimal("10000.00"));
		booking.setExtraGuestTotal(BigDecimal.ZERO);
		booking.setMealTotal(BigDecimal.ZERO);
		booking.setDiscountAmount(BigDecimal.ZERO);
		booking.setGstAmount(new BigDecimal("1800.00"));
		booking.setSecurityDeposit(new BigDecimal("5000.00"));

		EcoLedgerBreakdown eco = calculator.calculateForConfirmedBooking(booking, prop);

		// Commission 20% = 2000.00; GST on comm 18% = 360.00; TCS 0.5% of 10000 = 50.00
		assertThat(eco.platformCommission()).isEqualByComparingTo("2000.00");
		assertThat(eco.gstOnCommission()).isEqualByComparingTo("360.00");
		assertThat(eco.tcsDeducted()).isEqualByComparingTo("50.00");
		// Net payout: 10000 + 1800 (GST pass-through) - 2000 - 360 - 50 = 9390.00
		assertThat(eco.netOwnerPayout()).isEqualByComparingTo("9390.00");

		EcoLedgerBreakdown halfRefundAdj = calculator.calculateRefundAdjustment(eco, new BigDecimal("0.50"));
		assertThat(halfRefundAdj.grossTariff()).isEqualByComparingTo("-5000.00");
		assertThat(halfRefundAdj.tcsDeducted()).isEqualByComparingTo("-25.00");
		assertThat(halfRefundAdj.netOwnerPayout()).isEqualByComparingTo("-4695.00");
	}

	@Test
	void neutralizesCsvFormulaInjectionOnStringCells() {
		assertThat(OwnerPayoutService.csv("=CMD()")).startsWith("'=");
		assertThat(OwnerPayoutService.csv("+SUM(A1)")).startsWith("'+");
		assertThat(OwnerPayoutService.csv("-2+3")).startsWith("'-");
		assertThat(OwnerPayoutService.csv("@HYPERLINK")).startsWith("'@");
		assertThat(OwnerPayoutService.csv("Cliffhouse, Villa")).isEqualTo("\"Cliffhouse, Villa\"");
	}
}
