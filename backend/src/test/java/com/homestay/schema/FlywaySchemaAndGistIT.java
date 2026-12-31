package com.homestay.schema;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.homestay.TestcontainersConfiguration;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.enums.BlockType;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.catalog.enums.UnitType;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
class FlywaySchemaAndGistIT {

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private PropertyRepository propertyRepository;

	@Autowired
	private UnitRepository unitRepository;

	@Autowired
	private AvailabilityBlockRepository blockRepository;

	@Autowired
	private PricingOverrideRepository overrideRepository;

	@Test
	void allSixteenAuditedTablesAndBtreeGistExist() {
		List<String> tables = jdbcTemplate.queryForList(
				"SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
				String.class);

		assertThat(tables).contains(
				"users",
				"properties",
				"property_caretakers",
				"property_media",
				"units",
				"meal_plans",
				"pricing_overrides",
				"coupons",
				"tax_rules",
				"bookings",
				"availability_blocks",
				"guest_kyc",
				"invoices",
				"booking_refunds",
				"payout_ledger",
				"outbox_events");

		Integer gistExtCount = jdbcTemplate.queryForObject(
				"SELECT COUNT(*) FROM pg_extension WHERE extname = 'btree_gist'",
				Integer.class);
		assertThat(gistExtCount).isEqualTo(1);
	}

	@Test
	void halfOpenDaterangeAllowsSameDayTurnoverAndBlocksOverlapsViaGist() {
		UserEntity owner = new UserEntity();
		owner.setFullName("Schema Test Owner");
		owner.setPhone("+919800000001");
		owner.setRole(UserRole.OWNER);
		owner = userRepository.save(owner);

		PropertyEntity property = new PropertyEntity();
		property.setOwnerId(owner.getId());
		property.setName("GIST Test Villa");
		property.setSlug("gist-test-villa");
		property.setCity("Alibaug");
		property.setState("Maharashtra");
		property.setAddress("Beach Road");
		property = propertyRepository.save(property);

		UnitEntity entireVilla = new UnitEntity();
		entireVilla.setPropertyId(property.getId());
		entireVilla.setName("Entire Villa");
		entireVilla.setUnitType(UnitType.ENTIRE_VILLA);
		entireVilla.setBaseGuests(4);
		entireVilla.setMaxGuests(6);
		entireVilla.setWeekdayPrice(new BigDecimal("12000.00"));
		entireVilla.setWeekendPrice(new BigDecimal("15000.00"));
		entireVilla = unitRepository.save(entireVilla);

		UnitEntity room1 = new UnitEntity();
		room1.setPropertyId(property.getId());
		room1.setParentUnitId(entireVilla.getId());
		room1.setName("Room 1");
		room1.setUnitType(UnitType.ROOM);
		room1.setBaseGuests(2);
		room1.setMaxGuests(3);
		room1.setWeekdayPrice(new BigDecimal("5000.00"));
		room1.setWeekendPrice(new BigDecimal("6500.00"));
		room1 = unitRepository.save(room1);

		AvailabilityBlockEntity stay1 = new AvailabilityBlockEntity();
		stay1.setUnitId(room1.getId());
		stay1.setStayDates(new LocalDateRange(LocalDate.of(2027, 10, 10), LocalDate.of(2027, 10, 12)));
		stay1.setBlockType(BlockType.OWNER_BLOCK);
		blockRepository.saveAndFlush(stay1);

		// Same-day turnover [Oct 12, Oct 14) must succeed
		AvailabilityBlockEntity stay2 = new AvailabilityBlockEntity();
		stay2.setUnitId(room1.getId());
		stay2.setStayDates(new LocalDateRange(LocalDate.of(2027, 10, 12), LocalDate.of(2027, 10, 14)));
		stay2.setBlockType(BlockType.OWNER_BLOCK);
		blockRepository.saveAndFlush(stay2);

		// Overlapping [Oct 11, Oct 13) must fail via GIST exclusion constraint
		AvailabilityBlockEntity overlapping = new AvailabilityBlockEntity();
		overlapping.setUnitId(room1.getId());
		overlapping.setStayDates(new LocalDateRange(LocalDate.of(2027, 10, 11), LocalDate.of(2027, 10, 13)));
		overlapping.setBlockType(BlockType.MAINTENANCE);
		assertThatThrownBy(() -> blockRepository.saveAndFlush(overlapping))
				.isInstanceOf(DataIntegrityViolationException.class);

		// Pricing overrides GIST exclusion check
		PricingOverrideEntity po1 = new PricingOverrideEntity();
		po1.setUnitId(room1.getId());
		po1.setOverrideDates(new LocalDateRange(LocalDate.of(2027, 12, 24), LocalDate.of(2027, 12, 27)));
		po1.setNightlyPrice(new BigDecimal("8500.00"));
		po1.setMinNights(2);
		po1.setLabel("Christmas");
		overrideRepository.saveAndFlush(po1);

		PricingOverrideEntity poOverlap = new PricingOverrideEntity();
		poOverlap.setUnitId(room1.getId());
		poOverlap.setOverrideDates(new LocalDateRange(LocalDate.of(2027, 12, 26), LocalDate.of(2027, 12, 28)));
		poOverlap.setNightlyPrice(new BigDecimal("9000.00"));
		poOverlap.setMinNights(1);
		assertThatThrownBy(() -> overrideRepository.saveAndFlush(poOverlap))
				.isInstanceOf(DataIntegrityViolationException.class);
	}
}
