package com.homestay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.booking.entity.AvailabilityBlockEntity;
import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.enums.BlockType;
import com.homestay.booking.enums.BookingSource;
import com.homestay.booking.enums.BookingStatus;
import com.homestay.booking.repository.AvailabilityBlockRepository;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.PropertyReviewRepository;
import com.homestay.catalog.repository.SharedShortlistRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.security.JwtTokenProvider;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class GuestFaangFeaturesIT {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ObjectMapper objectMapper;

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
	private PricingOverrideRepository overrideRepository;

	@Autowired
	private PropertyReviewRepository reviewRepository;

	@Autowired
	private SharedShortlistRepository shortlistRepository;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private PasswordEncoder passwordEncoder;

	@Test
	void calendarGeoBoundsReviewsShortlistsSseAndTelemetryWorkEndToEnd() throws Exception {
		UserEntity owner = createUser("FAANG Owner", "+919400000101", "faang-owner@homestay.local", UserRole.OWNER);
		UserEntity guest = createUser("Vikram Joshi", "+919400000102", "faang-guest@homestay.local", UserRole.GUEST);
		UserEntity otherGuest = createUser("Neha Bisht", "+919400000103", "faang-other@homestay.local", UserRole.GUEST);
		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);
		String otherToken = "Bearer " + jwtTokenProvider.generateAccessToken(otherGuest);

		PropertyEntity ridgeVilla = new PropertyEntity();
		ridgeVilla.setOwnerId(owner.getId());
		ridgeVilla.setName("Saffron Ridge Mukteshwar");
		ridgeVilla.setSlug("saffron-ridge-mukteshwar-it");
		ridgeVilla.setCity("Mukteshwar");
		ridgeVilla.setState("Uttarakhand");
		ridgeVilla.setAddress("Sitla Ridge");
		ridgeVilla.setLatitude(new BigDecimal("29.472000"));
		ridgeVilla.setLongitude(new BigDecimal("79.648000"));
		ridgeVilla.setSecurityDepositDefault(new BigDecimal("10000.00"));
		ridgeVilla.setAmenities(List.of("Nanda Devi Snow View", "Wood-Burning Fireplace", "High-Speed Fiber Wi-Fi"));
		ridgeVilla.setPublished(true);
		ridgeVilla = propertyRepository.save(ridgeVilla);

		PropertyEntity farVilla = new PropertyEntity();
		farVilla.setOwnerId(owner.getId());
		farVilla.setName("Distant Landour Villa");
		farVilla.setSlug("distant-landour-villa-it");
		farVilla.setCity("Mussoorie");
		farVilla.setState("Uttarakhand");
		farVilla.setAddress("Landour Loop");
		farVilla.setLatitude(new BigDecimal("30.460800"));
		farVilla.setLongitude(new BigDecimal("78.097500"));
		farVilla.setSecurityDepositDefault(new BigDecimal("12000.00"));
		farVilla.setPublished(true);
		farVilla = propertyRepository.save(farVilla);

		UnitEntity entireVilla = createUnit(ridgeVilla.getId(), null, "Full Ridge Manor", UnitType.ENTIRE_VILLA, "21000.00", "25000.00");
		UnitEntity room1 = createUnit(ridgeVilla.getId(), entireVilla.getId(), "Room 1 Hearth", UnitType.ROOM, "8000.00", "9500.00");
		UnitEntity room2 = createUnit(ridgeVilla.getId(), entireVilla.getId(), "Room 2 Orchard", UnitType.ROOM, "7800.00", "9200.00");
		createUnit(farVilla.getId(), null, "Full Landour Manor", UnitType.ENTIRE_VILLA, "26000.00", "30000.00");

		LocalDate base = LocalDate.now(IST).plusDays(5);
		// Block Room 1 on [base+1, base+3) -> Room 1 & Entire Villa unavailable on base+1 & base+2; Room 2 available!
		AvailabilityBlockEntity block = new AvailabilityBlockEntity();
		block.setUnitId(room1.getId());
		block.setStayDates(new LocalDateRange(base.plusDays(1), base.plusDays(3)));
		block.setBlockType(BlockType.BOOKING);
		blockRepository.saveAndFlush(block);

		// Override on Entire Villa for [base+4, base+6) with minNights=3
		PricingOverrideEntity override = new PricingOverrideEntity();
		override.setUnitId(entireVilla.getId());
		override.setOverrideDates(new LocalDateRange(base.plusDays(4), base.plusDays(6)));
		override.setNightlyPrice(new BigDecimal("31500.00"));
		override.setMinNights(3);
		override.setLabel("Seasonal Peak");
		overrideRepository.saveAndFlush(override);

		// 1. Leaf-Unit availability calendar on Entire Villa vs Room 2
		mockMvc.perform(get("/api/v1/properties/{slug}/availability-calendar", ridgeVilla.getSlug())
						.param("from", base.toString())
						.param("days", "8"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.unitId").value(entireVilla.getId().toString()))
				.andExpect(jsonPath("$.days[0].available").value(true))
				.andExpect(jsonPath("$.days[1].available").value(false))
				.andExpect(jsonPath("$.days[2].available").value(false))
				.andExpect(jsonPath("$.days[3].available").value(true)) // Half-open turnover day!
				.andExpect(jsonPath("$.days[4].nightlyPrice").value(31500.0))
				.andExpect(jsonPath("$.days[4].minNights").value(3));

		mockMvc.perform(get("/api/v1/properties/{slug}/availability-calendar", ridgeVilla.getSlug())
						.param("unitId", room2.getId().toString())
						.param("from", base.toString())
						.param("days", "4"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.days[1].available").value(true));

		// 2. Geo bounds search filters Kumaon viewport and rejects inverted bounds
		mockMvc.perform(get("/api/v1/properties")
						.param("minLat", "29.20")
						.param("maxLat", "29.70")
						.param("minLng", "79.30")
						.param("maxLng", "79.90"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[?(@.slug=='saffron-ridge-mukteshwar-it')]").exists())
				.andExpect(jsonPath("$.content[?(@.slug=='distant-landour-villa-it')]").isEmpty());

		mockMvc.perform(get("/api/v1/properties")
						.param("minLat", "31.0")
						.param("maxLat", "29.0"))
				.andExpect(status().isBadRequest());

		// 3. Verified review gating (400 if CONFIRMED, 403 if wrong user, 201 if COMPLETED, 409 duplicate)
		BookingEntity booking = new BookingEntity();
		booking.setBookingCode("HS-FAANG1");
		booking.setPropertyId(ridgeVilla.getId());
		booking.setUnitId(entireVilla.getId());
		booking.setGuestId(guest.getId());
		booking.setCheckIn(base.minusDays(20));
		booking.setCheckOut(base.minusDays(18));
		booking.setAdults(4);
		booking.setStatus(BookingStatus.CONFIRMED);
		booking.setSource(BookingSource.DIRECT);
		booking.setBaseTariff(new BigDecimal("42000.00"));
		booking.setGstAmount(new BigDecimal("7560.00"));
		booking.setTotalPayable(new BigDecimal("59560.00"));
		booking.setSecurityDeposit(new BigDecimal("10000.00"));
		booking = bookingRepository.saveAndFlush(booking);

		String reviewPayload = """
				{
				  "overallRating": 5,
				  "caretakerScore": 5,
				  "cleanlinessScore": 5,
				  "connectivityScore": 4,
				  "warmthScore": 5,
				  "comment": "Crisp sunrise over Trishul and extraordinarily thoughtful caretaker hospitality."
				}
				""";

		mockMvc.perform(post("/api/v1/bookings/{code}/review", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, otherToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(reviewPayload))
				.andExpect(status().isForbidden());

		mockMvc.perform(post("/api/v1/bookings/{code}/review", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(reviewPayload))
				.andExpect(status().isBadRequest());

		booking.setStatus(BookingStatus.COMPLETED);
		bookingRepository.saveAndFlush(booking);

		mockMvc.perform(post("/api/v1/bookings/{code}/review", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(reviewPayload))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.guestDisplayName").value("Vikram J."))
				.andExpect(jsonPath("$.verifiedStay").value(true));

		mockMvc.perform(post("/api/v1/bookings/{code}/review", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(reviewPayload))
				.andExpect(status().isConflict());

		mockMvc.perform(get("/api/v1/properties/{slug}/reviews", ridgeVilla.getSlug()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.summary.reviewCount").value(1))
				.andExpect(jsonPath("$.summary.averageRating").value(5.0))
				.andExpect(jsonPath("$.reviews[0].overallRating").value(5));

		// 4. Shareable shortlist create + fetch + upvote persistence
		MvcResult shortlistRes = mockMvc.perform(post("/api/v1/shortlists")
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "title": "Diwali Kumaon Reunion",
								  "adults": 4,
								  "children": 2,
								  "propertyIds": ["%s", "%s"]
								}
								""".formatted(ridgeVilla.getId(), farVilla.getId())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.shareToken").isNotEmpty())
				.andExpect(jsonPath("$.properties.length()").value(2))
				.andReturn();

		JsonNode shortlistJson = objectMapper.readTree(shortlistRes.getResponse().getContentAsString());
		String token = shortlistJson.get("shareToken").asString();

		mockMvc.perform(post("/api/v1/shortlists/{token}/vote", token)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{ "propertyId": "%s" }
								""".formatted(ridgeVilla.getId())))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.votes['" + ridgeVilla.getId() + "']").value(1));

		mockMvc.perform(get("/api/v1/shortlists/{token}", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.title").value("Diwali Kumaon Reunion"))
				.andExpect(jsonPath("$.votes['" + ridgeVilla.getId() + "']").value(1));
		assertThat(shortlistRepository.findByShareToken(token)).isPresent();
		assertThat(reviewRepository.countByPropertyId(ridgeVilla.getId())).isEqualTo(1L);

		// 5. SSE booking status stream RBAC + event delivery (terminal COMPLETED emits & closes immediately)
		mockMvc.perform(get("/api/v1/bookings/{code}/events", booking.getBookingCode()))
				.andExpect(status().isUnauthorized());

		mockMvc.perform(get("/api/v1/bookings/{code}/events", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, otherToken))
				.andExpect(status().isForbidden());

		MvcResult sseAsync = mockMvc.perform(get("/api/v1/bookings/{code}/events", booking.getBookingCode())
						.header(HttpHeaders.AUTHORIZATION, guestToken)
						.accept(MediaType.TEXT_EVENT_STREAM))
				.andExpect(request().asyncStarted())
				.andReturn();

		MvcResult sseDone = mockMvc.perform(asyncDispatch(sseAsync))
				.andExpect(status().isOk())
				.andReturn();
		assertThat(sseDone.getResponse().getContentAsString()).contains("HS-FAANG1");
		assertThat(sseDone.getResponse().getContentAsString()).contains("COMPLETED");

		// 6. Web Vitals RUM & Funnel Telemetry validation + acceptance
		mockMvc.perform(post("/api/v1/telemetry/web-vitals")
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{ "metricName": "LCP", "value": 1240.5, "route": "/stays/Mukteshwar", "deviceType": "desktop" }
								"""))
				.andExpect(status().isAccepted());

		mockMvc.perform(post("/api/v1/telemetry/web-vitals")
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{ "metricName": "INVALID_METRIC", "value": 100.0, "route": "/" }
								"""))
				.andExpect(status().isBadRequest());
	}

	private UserEntity createUser(String name, String phone, String email, UserRole role) {
		UserEntity u = new UserEntity();
		u.setFullName(name);
		u.setPhone(phone);
		u.setEmail(email);
		u.setPasswordHash(passwordEncoder.encode("StrongPass#2026"));
		u.setRole(role);
		u.setActive(true);
		return userRepository.save(u);
	}

	private UnitEntity createUnit(
			UUID propertyId, UUID parentId, String name, UnitType type, String weekday, String weekend) {
		UnitEntity u = new UnitEntity();
		u.setPropertyId(propertyId);
		u.setParentUnitId(parentId);
		u.setName(name);
		u.setUnitType(type);
		u.setBaseGuests(type == UnitType.ENTIRE_VILLA ? 6 : 2);
		u.setMaxGuests(type == UnitType.ENTIRE_VILLA ? 10 : 3);
		u.setWeekdayPrice(new BigDecimal(weekday));
		u.setWeekendPrice(new BigDecimal(weekend));
		u.setExtraGuestPrice(new BigDecimal("1500.00"));
		u.setActive(true);
		return unitRepository.save(u);
	}
}
