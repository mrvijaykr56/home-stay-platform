package com.homestay.pricing;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.homestay.booking.repository.LeafUnitAvailabilityRepository;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.exception.BadRequestException;
import com.homestay.common.exception.ResourceNotFoundException;
import com.homestay.pricing.dto.BookingQuoteRequest;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import com.homestay.pricing.service.PricingService;

class PricingServiceEdgeCasesTest {

	@Test
	void coversQuoteValidationAndMissingUnitGuards() {
		UnitRepository unitRepo = mock(UnitRepository.class);
		PropertyRepository propRepo = mock(PropertyRepository.class);
		PricingService svc = new PricingService(
				unitRepo, propRepo, mock(PricingOverrideRepository.class),
				mock(MealPlanRepository.class), mock(CouponRepository.class),
				mock(TaxRuleRepository.class), mock(LeafUnitAvailabilityRepository.class));

		UUID unitId = UUID.randomUUID();
		BookingQuoteRequest badDates = new BookingQuoteRequest(
				unitId, LocalDate.of(2027, 4, 12), LocalDate.of(2027, 4, 10), 2, 0, null, null, null, null, null);
		assertThatThrownBy(() -> svc.calculatePublicQuote(badDates)).isInstanceOf(BadRequestException.class);

		BookingQuoteRequest validReq = new BookingQuoteRequest(
				unitId, LocalDate.of(2027, 4, 10), LocalDate.of(2027, 4, 12), 10, 0, null, null, null, null, null);
		when(unitRepo.findById(unitId)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> svc.calculatePublicQuote(validReq)).isInstanceOf(ResourceNotFoundException.class);

		UnitEntity inactive = new UnitEntity();
		inactive.setActive(false);
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(inactive));
		assertThatThrownBy(() -> svc.calculatePublicQuote(validReq)).isInstanceOf(BadRequestException.class);

		UnitEntity unit = new UnitEntity();
		unit.setActive(true);
		unit.setPropertyId(UUID.randomUUID());
		unit.setMaxGuests(4);
		when(unitRepo.findById(unitId)).thenReturn(Optional.of(unit));
		assertThatThrownBy(() -> svc.calculatePublicQuote(validReq)).isInstanceOf(ResourceNotFoundException.class);
	}
}
