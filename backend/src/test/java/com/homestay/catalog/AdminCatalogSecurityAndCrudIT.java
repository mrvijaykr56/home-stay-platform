package com.homestay.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.homestay.TestcontainersConfiguration;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.security.JwtTokenProvider;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class AdminCatalogSecurityAndCrudIT {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private JwtTokenProvider jwtTokenProvider;

	@Autowired
	private ObjectMapper objectMapper;

	@Autowired
	private com.homestay.pricing.repository.TaxRuleRepository taxRuleRepository;

	@org.junit.jupiter.api.AfterEach
	void cleanupTaxRules() {
		taxRuleRepository.deleteAll();
	}

	@Test
	void nonAdminsReceive403AndAdminCrudPersistsAllCatalogResources() throws Exception {
		UserEntity admin = createUser("Admin User", "+919700000001", "admin-it@homestay.local", UserRole.ADMIN);
		UserEntity owner = createUser("Owner User", "+919700000002", "owner-it@homestay.local", UserRole.OWNER);
		UserEntity guest = createUser("Guest User", "+919700000003", "guest-it@homestay.local", UserRole.GUEST);

		String adminToken = "Bearer " + jwtTokenProvider.generateAccessToken(admin);
		String ownerToken = "Bearer " + jwtTokenProvider.generateAccessToken(owner);
		String guestToken = "Bearer " + jwtTokenProvider.generateAccessToken(guest);

		// Unauthenticated -> 401; Guest & Owner -> 403
		mockMvc.perform(get("/api/v1/admin/properties"))
				.andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/v1/admin/properties").header(HttpHeaders.AUTHORIZATION, guestToken))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/admin/coupons").header(HttpHeaders.AUTHORIZATION, ownerToken))
				.andExpect(status().isForbidden());

		// 1. Create Property
		String propBody = """
				{
				  "ownerId": "%s",
				  "name": "Sahyadri Crest Villa",
				  "slug": "sahyadri-crest-villa",
				  "city": "Lonavala",
				  "state": "Maharashtra",
				  "address": "Tungarli Hills, Plot 8",
				  "gstRegistered": true,
				  "gstin": "27ABCDE1234F1Z5",
				  "commissionPct": 25.00,
				  "securityDepositDefault": 10000.00,
				  "amenities": ["Private Pool", "Pet-Friendly"],
				  "policies": {"checkIn": "14:00", "checkOut": "11:00"}
				}
				""".formatted(owner.getId());

		MvcResult propRes = mockMvc.perform(post("/api/v1/admin/properties")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(propBody))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.slug").value("sahyadri-crest-villa"))
				.andReturn();

		UUID propertyId = UUID.fromString(objectMapper.readTree(propRes.getResponse().getContentAsString())
				.get("id").stringValue());

		// 2. Create Parent ENTIRE_VILLA and Child ROOM units
		String villaUnitBody = """
				{
				  "parentUnitId": null,
				  "name": "Entire 4BHK Villa",
				  "unitType": "ENTIRE_VILLA",
				  "baseGuests": 8,
				  "maxGuests": 12,
				  "weekdayPrice": 22000.00,
				  "weekendPrice": 28000.00,
				  "extraGuestPrice": 2000.00
				}
				""";

		MvcResult villaRes = mockMvc.perform(post("/api/v1/admin/properties/{id}/units", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(villaUnitBody))
				.andExpect(status().isCreated())
				.andReturn();

		UUID entireVillaId = UUID.fromString(objectMapper.readTree(villaRes.getResponse().getContentAsString())
				.get("id").stringValue());

		String roomBody = """
				{
				  "parentUnitId": "%s",
				  "name": "Master Suite",
				  "unitType": "ROOM",
				  "baseGuests": 2,
				  "maxGuests": 3,
				  "weekdayPrice": 6000.00,
				  "weekendPrice": 7500.00,
				  "extraGuestPrice": 1500.00
				}
				""".formatted(entireVillaId);

		mockMvc.perform(post("/api/v1/admin/properties/{id}/units", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(roomBody))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.parentUnitId").value(entireVillaId.toString()));

		// 3. Create Meal Plan
		mockMvc.perform(post("/api/v1/admin/properties/{id}/meal-plans", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"name":"All Meals","vegAdultPrice":1200.00,"nonVegAdultPrice":1500.00,"childPrice":700.00}
								"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.name").value("All Meals"));

		// 4. Create Coupon
		mockMvc.perform(post("/api/v1/admin/coupons")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "code":"MONSOON10",
								  "discountType":"PERCENTAGE",
								  "discountValue":10.00,
								  "maxDiscount":3000.00,
								  "minBookingValue":10000.00,
								  "validFrom":"2026-01-01T00:00:00Z",
								  "validUntil":"2028-01-01T00:00:00Z",
								  "usageLimit":100
								}
								"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.code").value("MONSOON10"));

		// 5. Create Tax Rule
		mockMvc.perform(post("/api/v1/admin/tax-rules")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "minNightlyTariff": 0.00,
								  "maxNightlyTariff": 7500.00,
								  "gstPct": 12.00,
								  "effectiveFrom": "2026-04-01",
								  "effectiveTo": null,
								  "description": "Mid tariff accommodation GST"
								}
								"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.gstPct").value(12.0));

		// 6. Upload Public Media (valid PNG magic bytes) + Publish + Public Read + Delete Media
		byte[] pngBytes = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
		MockMultipartFile file = new MockMultipartFile("file", "pool.png", "image/png", pngBytes);

		MvcResult mediaRes = mockMvc.perform(multipart("/api/v1/admin/properties/{id}/media", propertyId)
						.file(file)
						.param("caption", "Infinity Pool")
						.param("displayOrder", "0")
						.param("hero", "true")
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.hero").value(true))
				.andReturn();

		JsonNode mediaJson = objectMapper.readTree(mediaRes.getResponse().getContentAsString());
		String mediaId = mediaJson.get("id").stringValue();
		String r2Key = mediaJson.get("r2Key").stringValue();
		assertThat(r2Key).startsWith("properties/" + propertyId + "/");

		// ISS-056 regression: uploading a second image with hero=true must flush old hero=false before INSERT
		MockMultipartFile secondFile = new MockMultipartFile("file", "deck.png", "image/png", pngBytes);
		MvcResult secondMediaRes = mockMvc.perform(multipart("/api/v1/admin/properties/{id}/media", propertyId)
						.file(secondFile)
						.param("caption", "Sunset Deck")
						.param("displayOrder", "1")
						.param("hero", "true")
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.hero").value(true))
				.andReturn();
		String secondMediaId = objectMapper.readTree(secondMediaRes.getResponse().getContentAsString()).get("id").stringValue();

		// Promote original media back to hero=true via PUT metadata update
		mockMvc.perform(put("/api/v1/admin/media/{mediaId}", mediaId)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"caption":"Infinity Pool","displayOrder":0,"hero":true}
								"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.hero").value(true));

		mockMvc.perform(delete("/api/v1/admin/media/{mediaId}", secondMediaId)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isNoContent());

		// Publish property and read publicly
		mockMvc.perform(patch("/api/v1/admin/properties/{id}/publish", propertyId)
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"published\":true}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.published").value(true));

		mockMvc.perform(get("/api/v1/properties/sahyadri-crest-villa"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.property.name").value("Sahyadri Crest Villa"))
				.andExpect(jsonPath("$.property.ownerId").doesNotExist())
				.andExpect(jsonPath("$.property.commissionPct").doesNotExist())
				.andExpect(jsonPath("$.property.gstRegistered").doesNotExist())
				.andExpect(jsonPath("$.property.gstin").doesNotExist())
				.andExpect(jsonPath("$.units.length()").value(2))
				.andExpect(jsonPath("$.media.length()").value(1))
				.andExpect(jsonPath("$.mealPlans.length()").value(1));

		mockMvc.perform(get("/api/v1/properties"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content[0].ownerId").doesNotExist())
				.andExpect(jsonPath("$.content[0].commissionPct").doesNotExist())
				.andExpect(jsonPath("$.content[0].gstin").doesNotExist());

		// Numeric(10,2) upper-bound validation must return 400 (not DB 409/500)
		mockMvc.perform(post("/api/v1/admin/tax-rules")
						.header(HttpHeaders.AUTHORIZATION, adminToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "minNightlyTariff": 100000000.00,
								  "maxNightlyTariff": null,
								  "gstPct": 18.00,
								  "effectiveFrom": "2026-04-01",
								  "effectiveTo": null,
								  "description": "Overflow slab"
								}
								"""))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

		// Path traversal probe against local public media endpoint must be rejected (400)
		mockMvc.perform(get("/media/..%2Fprivate-kyc/secret.png"))
				.andExpect(status().isBadRequest());

		mockMvc.perform(delete("/api/v1/admin/media/{mediaId}", mediaId)
						.header(HttpHeaders.AUTHORIZATION, adminToken))
				.andExpect(status().isNoContent());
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
