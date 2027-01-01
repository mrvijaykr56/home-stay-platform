package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.UnitRepository;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class SearchAndPricingIT {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private PropertyRepository propertyRepository;

	@Autowired
	private UnitRepository unitRepository;

	@Autowired
	private AvailabilityBlockRepository blockRepository;

	@Autowired
	private BookingRepository bookingRepository;

	@Autowired
	private MealPlanRepository mealPlanRepository;

	@Autowired
	private TaxRuleRepository taxRuleRepository;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private EntityManagerFactory entityManagerFactory;

	@Test
	void leafUnitSearchExcludesEntireVillaWhenRoom1BlockedButKeepsRoom2AndAllowsSameDayTurnover() throws Exception {
		UserEntity admin = createUser("Search Admin", "+919600000001", "search-admin@homestay.local", UserRole.ADMIN);
		UserEntity owner = createUser("Search Owner", "+919600000002", "search-owner@homestay.local", UserRole.OWNER);
		UserEntity guest = createUser("Search Guest", "+919600000003", "search-guest@homestay.local", UserRole.GUEST);
		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);

		PropertyEntity villa = new PropertyEntity();
		villa.setOwnerId(owner.getId());
		villa.setName("Emerald Mist Estate");
		villa.setSlug("emerald-mist-estate");
		villa.setCity("Lonavala");
		villa.setState("Maharashtra");
		villa.setAddress("Khandala Ridge");
		villa.setAmenities(List.of("Private Pool", "Pet-Friendly"));
		villa.setSecurityDepositDefault(new BigDecimal("10000.00"));
		villa.setPublished(true);
		villa = propertyRepository.save(villa);

		UnitEntity entireVilla = new UnitEntity();
		entireVilla.setPropertyId(villa.getId());
		entireVilla.setName("Entire 2BHK Villa");
		entireVilla.setUnitType(UnitType.ENTIRE_VILLA);
		entireVilla.setBaseGuests(4);
		entireVilla.setMaxGuests(8);
		entireVilla.setWeekdayPrice(new BigDecimal("12000.00"));
		entireVilla.setWeekendPrice(new BigDecimal("15000.00"));
		entireVilla.setExtraGuestPrice(new BigDecimal("1500.00"));
		entireVilla = unitRepository.save(entireVilla);

		UnitEntity room1 = new UnitEntity();
		room1.setPropertyId(villa.getId());
		room1.setParentUnitId(entireVilla.getId());
		room1.setName("Room 1 - Valley View");
		room1.setUnitType(UnitType.ROOM);
		room1.setBaseGuests(2);
		room1.setMaxGuests(3);
		room1.setWeekdayPrice(new BigDecimal("5000.00"));
		room1.setWeekendPrice(new BigDecimal("6000.00"));
		room1 = unitRepository.save(room1);

		UnitEntity room2 = new UnitEntity();
		room2.setPropertyId(villa.getId());
		room2.setParentUnitId(entireVilla.getId());
		room2.setName("Room 2 - Garden Suite");
		room2.setUnitType(UnitType.ROOM);
		room2.setBaseGuests(2);
		room2.setMaxGuests(3);
		room2.setWeekdayPrice(new BigDecimal("5500.00"));
		room2.setWeekendPrice(new BigDecimal("6500.00"));
		room2 = unitRepository.save(room2);

		// Block ONLY physical ROOM 1 on [2027-10-10, 2027-10-12)
		AvailabilityBlockEntity block = new AvailabilityBlockEntity();
		block.setUnitId(room1.getId());
		block.setStayDates(new LocalDateRange(LocalDate.of(2027, 10, 10), LocalDate.of(2027, 10, 12)));
		block.setBlockType(BlockType.BOOKING);
		blockRepository.saveAndFlush(block);

		// 1. Searching for 2 guests on [Oct 10, Oct 12) returns property with ONLY Room 2 bookable
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-10-10")
						.param("checkOut", "2027-10-12")
						.param("adults", "2")
						.param("pool", "true")
						.param("petFriendly", "true"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')].availableUnitCount")
						.value(containsInAnyOrder(1)));

		mockMvc.perform(get("/api/v1/properties/emerald-mist-estate")
						.param("checkIn", "2027-10-10")
						.param("checkOut", "2027-10-12")
						.param("adults", "2"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.availableUnitIds.length()").value(1))
				.andExpect(jsonPath("$.availableUnitIds[0]").value(room2.getId().toString()));

		// 2. Searching for 6 guests on [Oct 10, Oct 12) MUST EXCLUDE the property (Entire Villa blocked by Room 1)
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-10-10")
						.param("checkOut", "2027-10-12")
						.param("adults", "6"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')]").isEmpty());

		// 3. Same-day turnover [Oct 12, Oct 14) allows 6 guests (1 unit: ENTIRE_VILLA) & 2 guests (all 3 units)
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-10-12")
						.param("checkOut", "2027-10-14")
						.param("adults", "6"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')].availableUnitCount")
						.value(containsInAnyOrder(1)));

		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-10-12")
						.param("checkOut", "2027-10-14")
						.param("adults", "2"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')].availableUnitCount")
						.value(containsInAnyOrder(3)));

		// 4. Active PENDING hold on Room 2 excludes Room 2 from search until expiry
		BookingEntity activeHold = new BookingEntity();
		activeHold.setBookingCode("HS-HOLD-01");
		activeHold.setPropertyId(villa.getId());
		activeHold.setUnitId(room2.getId());
		activeHold.setGuestId(guest.getId());
		activeHold.setCheckIn(LocalDate.of(2027, 10, 10));
		activeHold.setCheckOut(LocalDate.of(2027, 10, 12));
		activeHold.setAdults(2);
		activeHold.setStatus(BookingStatus.PENDING);
		activeHold.setSource(BookingSource.DIRECT);
		activeHold.setHoldTtlMinutes(10);
		activeHold.setBaseTariff(new BigDecimal("11000.00"));
		activeHold.setGstAmount(new BigDecimal("1320.00"));
		activeHold.setTotalPayable(new BigDecimal("22320.00"));
		activeHold.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));
		bookingRepository.saveAndFlush(activeHold);

		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-10-10")
						.param("checkOut", "2027-10-12")
						.param("adults", "2"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')]").isEmpty());

		// 5. Admin configures seasonal override + tax slabs, and public quote API returns exact breakdown
		taxRuleRepository.deleteAll();
		TaxRuleEntity midSlab = new TaxRuleEntity();
		midSlab.setMinNightlyTariff(new BigDecimal("0.00"));
		midSlab.setMaxNightlyTariff(new BigDecimal("7500.00"));
		midSlab.setGstPct(new BigDecimal("12.00"));
		midSlab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
		midSlab.setDescription("Standard 12% GST");
		taxRuleRepository.saveAndFlush(midSlab);

		TaxRuleEntity highSlab = new TaxRuleEntity();
		highSlab.setMinNightlyTariff(new BigDecimal("7500.01"));
		highSlab.setGstPct(new BigDecimal("18.00"));
		highSlab.setEffectiveFrom(LocalDate.of(2026, 4, 1));
		highSlab.setDescription("Luxury 18% GST");
		taxRuleRepository.saveAndFlush(highSlab);

		mockMvc.perform(post("/api/v1/admin/units/{unitId}/pricing-overrides", entireVilla.getId())
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "startDate": "2027-10-12",
								  "endDate": "2027-10-13",
								  "nightlyPrice": 20000.00,
								  "minNights": 1,
								  "label": "Long Weekend"
								}
								"""))
				.andExpect(status().isCreated());

		// Overlapping pricing override rejected with 409 Conflict via GIST constraint
		mockMvc.perform(post("/api/v1/admin/units/{unitId}/pricing-overrides", entireVilla.getId())
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "startDate": "2027-10-12",
								  "endDate": "2027-10-14",
								  "nightlyPrice": 21000.00,
								  "minNights": 1,
								  "label": "Overlap"
								}
								"""))
				.andExpect(status().isConflict());

		MealPlanEntity meal = new MealPlanEntity();
		meal.setPropertyId(villa.getId());
		meal.setName("Breakfast & Dinner");
		meal.setVegAdultPrice(new BigDecimal("800.00"));
		meal.setNonVegAdultPrice(new BigDecimal("1000.00"));
		meal.setChildPrice(new BigDecimal("400.00"));
		meal = mealPlanRepository.saveAndFlush(meal);

		// Oct 12 (override 20000) + Oct 13 (Wed weekday 12000) = 32000 base tariff
		// 6 adults - 4 base = 2 extra guests * 1500 * 2 nights = 6000 extra
		// Meals: 6 veg adults * 800 * 2 = 9600
		// Taxable: 47600; GST 18% intra-state: CGST 4284 + SGST 4284 = 8568; Deposit = 10000 -> Total 66168.00
		mockMvc.perform(post("/api/v1/bookings/quote")
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "unitId": "%s",
								  "checkIn": "2027-10-12",
								  "checkOut": "2027-10-14",
								  "adults": 6,
								  "children": 0,
								  "mealPlanId": "%s"
								}
								""".formatted(entireVilla.getId(), meal.getId())))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.unitAvailable").value(true))
				.andExpect(jsonPath("$.baseTariff").value(32000.0))
				.andExpect(jsonPath("$.extraGuestTotal").value(6000.0))
				.andExpect(jsonPath("$.mealTotal").value(9600.0))
				.andExpect(jsonPath("$.appliedGstPct").value(18.0))
				.andExpect(jsonPath("$.cgstAmount").value(4284.0))
				.andExpect(jsonPath("$.sgstAmount").value(4284.0))
				.andExpect(jsonPath("$.securityDeposit").value(10000.0))
				.andExpect(jsonPath("$.totalPayable").value(66168.0));

		// 6. ISS-004 regression: minNights=3 override excludes 2-night search for 6 guests, allows 3-night search, and validates inverted price bounds
		mockMvc.perform(post("/api/v1/admin/units/{unitId}/pricing-overrides", entireVilla.getId())
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "startDate": "2027-11-10",
								  "endDate": "2027-11-15",
								  "nightlyPrice": 25000.00,
								  "minNights": 3,
								  "label": "Diwali Minimum Stay"
								}
								"""))
				.andExpect(status().isCreated());

		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-11-10")
						.param("checkOut", "2027-11-12")
						.param("adults", "6"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')]").isEmpty());

		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("checkIn", "2027-11-10")
						.param("checkOut", "2027-11-13")
						.param("adults", "6"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')].stayTotal").value(containsInAnyOrder(84000.0)));

		mockMvc.perform(get("/api/v1/properties")
						.param("minPrice", "20000")
						.param("maxPrice", "10000"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_PRICE_RANGE"));

		// 7. ISS-029 regression: dated PDP and search batch pricing_overrides in 1 SQL query instead of N+1
		for (int idx = 3; idx <= 5; idx++) {
			UnitEntity extraRoom = new UnitEntity();
			extraRoom.setPropertyId(villa.getId());
			extraRoom.setParentUnitId(entireVilla.getId());
			extraRoom.setName("Room " + idx + " - Ridge Wing");
			extraRoom.setUnitType(UnitType.ROOM);
			extraRoom.setBaseGuests(2);
			extraRoom.setMaxGuests(3);
			extraRoom.setWeekdayPrice(new BigDecimal("5200.00"));
			extraRoom.setWeekendPrice(new BigDecimal("6200.00"));
			unitRepository.saveAndFlush(extraRoom);
		}
		Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean prevStats = stats.isStatisticsEnabled();
		stats.setStatisticsEnabled(true);
		try {
			stats.clear();
			mockMvc.perform(get("/api/v1/properties/emerald-mist-estate")
							.param("checkIn", "2027-10-12")
							.param("checkOut", "2027-10-14")
							.param("adults", "2"))
					.andExpect(status().isOk())
					.andExpect(jsonPath("$.availableUnitIds.length()").value(6));
			// Without batching: 6 base queries (property, units, media, meals, availability, review summary) + 6 per-unit override queries = 12 statements.
			// With batching: 6 base queries + 1 batch override query = 7 statements max (zero N+1).
			assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(7L);
		}
		finally {
			stats.setStatisticsEnabled(prevStats);
		}

		// 8. Verify tag filter, sort parameter, and previewMediaUrls projection
		mockMvc.perform(get("/api/v1/properties")
						.param("city", "Lonavala")
						.param("tag", "entireVilla")
						.param("sort", "priceAsc"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='emerald-mist-estate')].previewMediaUrls").exists());
	}

	private UserEntity createUser(String name, String phone, String email, UserRole role) {
		UserEntity u = new UserEntity();
		u.setFullName(name);
		u.setPhone(phone);
		u.setEmail(email);
		u.setRole(role);
		u.setActive(true);
		return userRepository.save(u);
	}
}
