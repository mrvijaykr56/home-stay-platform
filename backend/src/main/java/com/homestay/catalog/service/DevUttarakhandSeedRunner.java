package com.homestay.catalog.service;

import com.homestay.catalog.entity.CouponEntity;
import com.homestay.catalog.entity.MealPlanEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.entity.PropertyMediaEntity;
import com.homestay.catalog.entity.PropertyReviewEntity;
import com.homestay.catalog.entity.UnitEntity;
import com.homestay.catalog.enums.DiscountType;
import com.homestay.catalog.enums.PropertyMediaType;
import com.homestay.catalog.enums.UnitType;
import com.homestay.catalog.repository.CouponRepository;
import com.homestay.catalog.repository.MealPlanRepository;
import com.homestay.catalog.repository.PropertyMediaRepository;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.catalog.repository.PropertyReviewRepository;
import com.homestay.catalog.repository.UnitRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.config.StorageProperties;
import com.homestay.common.persistence.LocalDateRange;
import com.homestay.common.storage.ObjectStorageAdapter;
import com.homestay.common.storage.StorageResult;
import com.homestay.pricing.entity.PricingOverrideEntity;
import com.homestay.pricing.entity.TaxRuleEntity;
import com.homestay.pricing.repository.PricingOverrideRepository;
import com.homestay.pricing.repository.TaxRuleRepository;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotent dev-profile seeder ensuring Uttarakhand properties, units, media, meal plans,
 * pricing overrides, active GST tax slabs, promotional coupons, and historical verified reviews exist in dev.
 */
@Component
@Profile("dev")
public class DevUttarakhandSeedRunner implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(DevUttarakhandSeedRunner.class);

	private final UserRepository userRepository;
	private final PropertyRepository propertyRepository;
	private final UnitRepository unitRepository;
	private final PropertyMediaRepository mediaRepository;
	private final MealPlanRepository mealPlanRepository;
	private final PricingOverrideRepository overrideRepository;
	private final TaxRuleRepository taxRuleRepository;
	private final CouponRepository couponRepository;
	private final ObjectStorageAdapter storageAdapter;
	private final StorageProperties storageProperties;
	private final PasswordEncoder passwordEncoder;
	private final PropertyReviewRepository reviewRepository;

	public DevUttarakhandSeedRunner(
			UserRepository userRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			PropertyMediaRepository mediaRepository,
			MealPlanRepository mealPlanRepository,
			PricingOverrideRepository overrideRepository,
			TaxRuleRepository taxRuleRepository,
			CouponRepository couponRepository,
			ObjectStorageAdapter storageAdapter,
			StorageProperties storageProperties,
			PasswordEncoder passwordEncoder) {
		this(userRepository, propertyRepository, unitRepository, mediaRepository, mealPlanRepository,
				overrideRepository, taxRuleRepository, couponRepository, storageAdapter,
				storageProperties, passwordEncoder, null);
	}

	@Autowired
	public DevUttarakhandSeedRunner(
			UserRepository userRepository,
			PropertyRepository propertyRepository,
			UnitRepository unitRepository,
			PropertyMediaRepository mediaRepository,
			MealPlanRepository mealPlanRepository,
			PricingOverrideRepository overrideRepository,
			TaxRuleRepository taxRuleRepository,
			CouponRepository couponRepository,
			ObjectStorageAdapter storageAdapter,
			StorageProperties storageProperties,
			PasswordEncoder passwordEncoder,
			PropertyReviewRepository reviewRepository) {
		this.userRepository = userRepository;
		this.propertyRepository = propertyRepository;
		this.unitRepository = unitRepository;
		this.mediaRepository = mediaRepository;
		this.mealPlanRepository = mealPlanRepository;
		this.overrideRepository = overrideRepository;
		this.taxRuleRepository = taxRuleRepository;
		this.couponRepository = couponRepository;
		this.storageAdapter = storageAdapter;
		this.storageProperties = storageProperties;
		this.passwordEncoder = passwordEncoder;
		this.reviewRepository = reviewRepository;
	}

	@Override
	@Transactional
	public void run(ApplicationArguments args) {
		seedTaxRules();
		seedCoupons();
		for (SeedVilla spec : buildSeedVillas()) {
			ensureVillaSeeded(spec);
		}
		ensureRichMediaForExistingProperties();
		ensureReviewsForExistingProperties();
		log.info("Dev Uttarakhand catalog seed verified across {} estates", propertyRepository.count());
	}

	private void ensureReviewsForExistingProperties() {
		if (reviewRepository == null) {
			return;
		}
		for (PropertyEntity property : propertyRepository.findAll()) {
			if (property.isPublished() && reviewRepository.countByPropertyId(property.getId()) == 0) {
				seedReviewsForProperty(property);
			}
		}
	}

	private void ensureRichMediaForExistingProperties() {
		Path packsRoot = Path.of(storageProperties.getLocalRootDir()).toAbsolutePath().normalize().resolve("seed-packs");
		if (!Files.isDirectory(packsRoot)) {
			return;
		}
		for (PropertyEntity property : propertyRepository.findAll()) {
			if (!property.isPublished()) {
				continue;
			}
			List<PropertyMediaEntity> existing = mediaRepository
					.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(property.getId());
			boolean hasVideo = existing.stream().anyMatch(m -> m.getMediaType() == PropertyMediaType.VIDEO);
			boolean hasPano = existing.stream().anyMatch(m -> m.getMediaType() == PropertyMediaType.PANORAMA_360);
			if (hasVideo && hasPano) {
				continue;
			}
			Path slugPack = packsRoot.resolve(property.getSlug());
			if (!Files.isDirectory(slugPack)) {
				slugPack = packsRoot.resolve("nanda-skyglass-mukteshwar");
			}
			if (!hasVideo) {
				Path videoFile = slugPack.resolve("tour.mp4");
				if (Files.isRegularFile(videoFile)) {
					seedAdditionalMedia(
							property,
							videoFile,
							"mp4",
							"video/mp4",
							PropertyMediaType.VIDEO,
							property.getName() + " — Guided Walkthrough Film",
							Math.max(5, existing.size()));
				}
			}
			if (!hasPano) {
				Path panoFile = slugPack.resolve("panorama-360.jpg");
				if (Files.isRegularFile(panoFile)) {
					seedAdditionalMedia(
							property,
							panoFile,
							"jpg",
							"image/jpeg",
							PropertyMediaType.PANORAMA_360,
							property.getName() + " — 360° Panoramic View",
							Math.max(6, existing.size() + 1));
				}
			}
		}
	}

	private void seedAdditionalMedia(
			PropertyEntity property,
			Path sourceFile,
			String extension,
			String contentType,
			PropertyMediaType mediaType,
			String caption,
			int displayOrder) {
		try {
			byte[] bytes = Files.readAllBytes(sourceFile);
			String key = "properties/" + property.getId() + "/seed-"
					+ mediaType.name().toLowerCase() + "-" + UUID.randomUUID() + "." + extension;
			StorageResult stored = storageAdapter.uploadPublicMedia(key, bytes, contentType);
			PropertyMediaEntity media = new PropertyMediaEntity();
			media.setPropertyId(property.getId());
			media.setR2Key(stored.key());
			media.setCdnUrl(stored.cdnUrl());
			media.setMediaType(mediaType);
			media.setCaption(caption);
			media.setDisplayOrder(displayOrder);
			media.setHero(false);
			mediaRepository.save(media);
		}
		catch (IOException ex) {
			log.warn("Skipped optional rich media seed {} for slug={}", sourceFile, property.getSlug(), ex);
		}
	}

	private void seedTaxRules() {
		if (!taxRuleRepository.findAllByOrderByEffectiveFromDescMinNightlyTariffAsc().isEmpty()) {
			return;
		}
		TaxRuleEntity lowerSlab = new TaxRuleEntity();
		lowerSlab.setMinNightlyTariff(new BigDecimal("0.00"));
		lowerSlab.setMaxNightlyTariff(new BigDecimal("7500.00"));
		lowerSlab.setGstPct(new BigDecimal("12.00"));
		lowerSlab.setEffectiveFrom(LocalDate.of(2025, 1, 1));
		lowerSlab.setDescription("Standard 12% accommodation GST slab up to INR 7,500/night");
		taxRuleRepository.save(lowerSlab);

		TaxRuleEntity luxurySlab = new TaxRuleEntity();
		luxurySlab.setMinNightlyTariff(new BigDecimal("7500.01"));
		luxurySlab.setMaxNightlyTariff(null);
		luxurySlab.setGstPct(new BigDecimal("18.00"));
		luxurySlab.setEffectiveFrom(LocalDate.of(2025, 1, 1));
		luxurySlab.setDescription("Luxury 18% accommodation GST slab above INR 7,500/night");
		taxRuleRepository.save(luxurySlab);
	}

	private void seedCoupons() {
		ensureCoupon("HILLS10", DiscountType.PERCENTAGE, "10.00", "5000.00", "5000.00");
		ensureCoupon("WELCOME1500", DiscountType.FLAT, "1500.00", null, "6000.00");
		ensureCoupon("UTTARAKHAND10", DiscountType.PERCENTAGE, "10.00", "5000.00", "5000.00");
		ensureCoupon("HIMALAYA2500", DiscountType.FLAT, "2500.00", null, "8000.00");
	}

	private void ensureCoupon(
			String code,
			DiscountType type,
			String value,
			String maxDiscount,
			String minBooking) {
		if (couponRepository.findByCodeIgnoreCase(code).isPresent()) {
			return;
		}
		CouponEntity c = new CouponEntity();
		c.setCode(code);
		c.setDiscountType(type);
		c.setDiscountValue(new BigDecimal(value));
		c.setMaxDiscount(maxDiscount != null ? new BigDecimal(maxDiscount) : null);
		c.setMinBookingValue(new BigDecimal(minBooking));
		c.setValidFrom(Instant.now().minus(7, ChronoUnit.DAYS));
		c.setValidUntil(Instant.now().plus(730, ChronoUnit.DAYS));
		c.setUsageLimit(500);
		c.setActive(true);
		couponRepository.save(c);
	}

	private void ensureVillaSeeded(SeedVilla spec) {
		PropertyEntity property = propertyRepository.findBySlug(spec.slug()).orElseGet(() -> {
			UserEntity owner = userRepository.findByEmailIgnoreCase(spec.ownerEmail())
					.orElseGet(() -> createOwnerUser(spec.ownerName(), spec.ownerEmail(), spec.ownerPhone()));
			PropertyEntity p = new PropertyEntity();
			p.setOwnerId(owner.getId());
			p.setName(spec.name());
			p.setSlug(spec.slug());
			p.setCity(spec.city());
			p.setState("Uttarakhand");
			p.setAddress(spec.address());
			p.setLatitude(spec.latitude());
			p.setLongitude(spec.longitude());
			p.setGstRegistered(spec.gstRegistered());
			p.setGstin(spec.gstRegistered() ? "05AABCH1234F1Z5" : null);
			p.setCommissionPct(new BigDecimal("22.00"));
			p.setSecurityDepositDefault(spec.securityDeposit());
			p.setAmenities(new ArrayList<>(spec.amenities()));
			p.setPolicies(new LinkedHashMap<>(spec.policies()));
			p.setPublished(true);
			return propertyRepository.save(p);
		});

		boolean dirtyMeta = false;
		Map<String, Object> policies = new LinkedHashMap<>(property.getPolicies() != null ? property.getPolicies() : Map.of());
		for (Map.Entry<String, Object> entry : spec.policies().entrySet()) {
			if (!policies.containsKey(entry.getKey())) {
				policies.put(entry.getKey(), entry.getValue());
				dirtyMeta = true;
			}
		}
		if (!property.isPublished()) {
			property.setPublished(true);
			dirtyMeta = true;
		}
		if (dirtyMeta) {
			property.setPolicies(policies);
			property = propertyRepository.save(property);
		}

		List<UnitEntity> units = unitRepository.findByPropertyIdOrderByUnitTypeAscNameAsc(property.getId());
		if (units.isEmpty()) {
			UnitEntity villa = new UnitEntity();
			villa.setPropertyId(property.getId());
			villa.setParentUnitId(null);
			villa.setName(spec.villaUnitName());
			villa.setUnitType(UnitType.ENTIRE_VILLA);
			villa.setBaseGuests(spec.rooms().size() * 2);
			villa.setMaxGuests(spec.rooms().size() * 3);
			villa.setWeekdayPrice(spec.villaWeekdayPrice());
			villa.setWeekendPrice(spec.villaWeekendPrice());
			villa.setExtraGuestPrice(new BigDecimal("2000.00"));
			villa.setActive(true);
			UnitEntity savedVilla = unitRepository.save(villa);

			List<UnitEntity> created = new ArrayList<>();
			created.add(savedVilla);
			for (SeedRoom roomSpec : spec.rooms()) {
				UnitEntity room = new UnitEntity();
				room.setPropertyId(property.getId());
				room.setParentUnitId(savedVilla.getId());
				room.setName(roomSpec.name());
				room.setUnitType(UnitType.ROOM);
				room.setBaseGuests(2);
				room.setMaxGuests(3);
				room.setWeekdayPrice(roomSpec.weekdayPrice());
				room.setWeekendPrice(roomSpec.weekendPrice());
				room.setExtraGuestPrice(new BigDecimal("1500.00"));
				room.setActive(true);
				created.add(unitRepository.save(room));
			}
			units = created;
		}

		if (mealPlanRepository.findByPropertyIdOrderByNameAsc(property.getId()).isEmpty()) {
			MealPlanEntity fullBoard = new MealPlanEntity();
			fullBoard.setPropertyId(property.getId());
			fullBoard.setName("Pahadi Full-Board Thali & Evening Chai (3 Meals)");
			fullBoard.setVegAdultPrice(new BigDecimal("1600.00"));
			fullBoard.setNonVegAdultPrice(new BigDecimal("2100.00"));
			fullBoard.setJainAdultPrice(new BigDecimal("1500.00"));
			fullBoard.setChildPrice(new BigDecimal("950.00"));
			fullBoard.setActive(true);
			mealPlanRepository.save(fullBoard);

			MealPlanEntity halfBoard = new MealPlanEntity();
			halfBoard.setPropertyId(property.getId());
			halfBoard.setName("Kumaoni Breakfast & Hearthside Dinner");
			halfBoard.setVegAdultPrice(new BigDecimal("1050.00"));
			halfBoard.setNonVegAdultPrice(new BigDecimal("1400.00"));
			halfBoard.setJainAdultPrice(new BigDecimal("950.00"));
			halfBoard.setChildPrice(new BigDecimal("600.00"));
			halfBoard.setActive(true);
			mealPlanRepository.save(halfBoard);
		}

		UnitEntity primaryVilla = units.stream()
				.filter(u -> u.getUnitType() == UnitType.ENTIRE_VILLA)
				.findFirst()
				.orElse(units.get(0));
		if (overrideRepository.findByUnitId(primaryVilla.getId()).isEmpty()) {
			PricingOverrideEntity festival = new PricingOverrideEntity();
			festival.setUnitId(primaryVilla.getId());
			LocalDate start = LocalDate.now().plusYears(1).withMonth(12).withDayOfMonth(20);
			festival.setOverrideDates(new LocalDateRange(start, start.plusDays(12)));
			festival.setNightlyPrice(primaryVilla.getWeekendPrice().add(new BigDecimal("4500.00")));
			festival.setMinNights(2);
			festival.setLabel("Winter Snow & Year-End Festival");
			overrideRepository.save(festival);
		}

		if (mediaRepository.findByPropertyIdOrderByHeroDescDisplayOrderAscCreatedAtAsc(property.getId()).isEmpty()) {
			seedDefaultGallery(property, spec.captions());
		}
		if (reviewRepository != null && reviewRepository.countByPropertyId(property.getId()) == 0) {
			seedReviewsForProperty(property);
		}
	}

	private void seedReviewsForProperty(PropertyEntity property) {
		PropertyReviewEntity r1 = new PropertyReviewEntity();
		r1.setPropertyId(property.getId());
		r1.setGuestDisplayName("Aarav M.");
		r1.setOverallRating(5);
		r1.setCaretakerScore(5);
		r1.setCleanlinessScore(5);
		r1.setConnectivityScore(5);
		r1.setWarmthScore(5);
		r1.setStayMonth("October 2026");
		r1.setVerifiedStay(true);
		r1.setComment("Woke up to crisp mountain views at " + property.getName()
				+ ". The caretaker team prepared unforgettable Pahadi dinners and kept the hearth warm all evening.");
		reviewRepository.save(r1);

		PropertyReviewEntity r2 = new PropertyReviewEntity();
		r2.setPropertyId(property.getId());
		r2.setGuestDisplayName("Meera S.");
		r2.setOverallRating(5);
		r2.setCaretakerScore(5);
		r2.setCleanlinessScore(5);
		r2.setConnectivityScore(4);
		r2.setWarmthScore(5);
		r2.setStayMonth("November 2026");
		r2.setVerifiedStay(true);
		r2.setComment("Spotless linen, seamless fiber Wi-Fi for remote calls, and effortless direct check-in with our extended family.");
		reviewRepository.save(r2);
	}

	private void seedDefaultGallery(PropertyEntity property, List<String> captions) {
		List<byte[]> fallbackImages = loadExistingOrSyntheticImages();
		for (int i = 0; i < 5; i++) {
			byte[] bytes = fallbackImages.get(i % fallbackImages.size());
			String key = "properties/" + property.getId() + "/seed-" + (i + 1) + "-" + UUID.randomUUID() + ".jpg";
			StorageResult stored = storageAdapter.uploadPublicMedia(key, bytes, "image/jpeg");
			PropertyMediaEntity media = new PropertyMediaEntity();
			media.setPropertyId(property.getId());
			media.setR2Key(stored.key());
			media.setCdnUrl(stored.cdnUrl());
			media.setCaption(i < captions.size() ? captions.get(i) : property.getName() + " View " + (i + 1));
			media.setDisplayOrder(i);
			media.setHero(i == 0);
			mediaRepository.save(media);
		}
	}

	private List<byte[]> loadExistingOrSyntheticImages() {
		List<byte[]> images = new ArrayList<>();
		Path root = Path.of(storageProperties.getLocalRootDir()).toAbsolutePath().normalize().resolve("public-media");
		if (Files.isDirectory(root)) {
			try (Stream<Path> walk = Files.walk(root)) {
				walk.filter(Files::isRegularFile)
						.filter(p -> p.getFileName().toString().toLowerCase().endsWith(".jpg"))
						.limit(5)
						.forEach(path -> {
							try {
								images.add(Files.readAllBytes(path));
							}
							catch (IOException ignored) {
								// Fall through to synthetic image generation if needed
							}
						});
			}
			catch (IOException ignored) {
				// Ignore filesystem walk issues and generate cleanly in memory
			}
		}
		if (images.isEmpty()) {
			images.add(createMinimalJpegBytes(new Color(31, 58, 50), new Color(180, 101, 62)));
		}
		return images;
	}

	private static byte[] createMinimalJpegBytes(Color top, Color bottom) {
		try {
			BufferedImage image = new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB);
			Graphics2D g = image.createGraphics();
			g.setPaint(new GradientPaint(0, 0, top, 0, 600, bottom));
			g.fillRect(0, 0, 800, 600);
			g.dispose();
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			ImageIO.write(image, "jpg", out);
			return out.toByteArray();
		}
		catch (IOException ex) {
			throw new IllegalStateException("Unable to generate fallback JPEG", ex);
		}
	}

	private UserEntity createOwnerUser(String fullName, String email, String phone) {
		return userRepository.findByPhone(phone).orElseGet(() -> {
			UserEntity u = new UserEntity();
			u.setFullName(fullName);
			u.setEmail(email.toLowerCase());
			u.setPhone(phone);
			u.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
			u.setRole(UserRole.OWNER);
			u.setActive(true);
			return userRepository.save(u);
		});
	}

	private List<SeedVilla> buildSeedVillas() {
		return List.of(
				new SeedVilla(
						"Nanda Skyglass Chalet",
						"nanda-skyglass-mukteshwar",
						"Mukteshwar",
						"Sitla-Chauli Ki Jali Ridge, Bhowali-Mukteshwar Rd, Mukteshwar, Uttarakhand 263138",
						new BigDecimal("29.472200"),
						new BigDecimal("79.647900"),
						false,
						new BigDecimal("14000.00"),
						"owner.mukteshwar@homestay.local",
						"Mukteshwar Ridge Host",
						"+919700000205",
						"Nanda Skyglass Chalet Full Estate (3 Suites)",
						new BigDecimal("23500.00"),
						new BigDecimal("28000.00"),
						List.of(
								new SeedRoom("Apricot Orchard Ridge Suite", new BigDecimal("8200.00"), new BigDecimal("9900.00")),
								new SeedRoom("Hearthside Cedar Room", new BigDecimal("6900.00"), new BigDecimal("8400.00")),
								new SeedRoom("Trishul Peak Glass Loft Suite", new BigDecimal("9400.00"), new BigDecimal("11400.00"))),
						List.of("Nanda Devi Snow-Peak View", "Suspended Hearth Fireplace", "Apple & Apricot Orchard",
								"Cantilevered Glass Deck", "Chef on Call", "Radiant Floor Heating", "High-Speed Fiber Wi-Fi"),
						Map.of(
								"altitudeFt", 7200,
								"nearestHubDrive", "2h 15m from Kathgodam Railway Station (54 km)",
								"roadAccess", "Paved mountain road; sedan & SUV access with 3 private bays",
								"heatingType", "Suspended oak hearth + radiant underfloor heating",
								"powerBackup", "10 kVA hybrid solar + silent DG backup",
								"networkStrength", "150 Mbps Airtel Fiber + Jio 5G",
								"regionGroup", "Kumaon",
								"checkInTime", "14:00 IST",
								"checkOutTime", "11:00 IST",
								"cancellationPolicy", "STANDARD_14_7"),
						List.of("Cantilevered chalet overlooking Nanda Devi peaks", "Floor-to-ceiling snow-view conservatory",
								"Orchard terrace alfresco dining", "Oak hearth lounge", "Suite panorama balcony")),
				new SeedVilla(
						"Katarmal Cedar Heritage Villa",
						"katarmal-cedar-almora",
						"Almora",
						"Kasardevi-Katarmal Ridge Trail, Almora, Uttarakhand 263601",
						new BigDecimal("29.622400"),
						new BigDecimal("79.651200"),
						false,
						new BigDecimal("12000.00"),
						"owner.almora@homestay.local",
						"Kumaon Heritage Host",
						"+919700000206",
						"Katarmal Heritage Estate (3 Stone Suites)",
						new BigDecimal("21000.00"),
						new BigDecimal("25000.00"),
						List.of(
								new SeedRoom("Kumaoni Stone Courtyard Suite", new BigDecimal("7200.00"), new BigDecimal("8600.00")),
								new SeedRoom("Deodar Canopy Attic", new BigDecimal("6800.00"), new BigDecimal("8100.00")),
								new SeedRoom("Panchachuli Horizon Room", new BigDecimal("7800.00"), new BigDecimal("9200.00"))),
						List.of("Snow Views", "Private Fireplace", "Deodar Forest", "Chef on Call",
								"Pet-Friendly", "Private Lawn", "High-Speed Fiber Wi-Fi"),
						Map.ofEntries(
								Map.entry("altitudeFt", 6150),
								Map.entry("nearestHubDrive", "2h 35m from Kathgodam Railway Station (82 km)"),
								Map.entry("roadAccess", "Paved pine lane; direct villa porch parking"),
								Map.entry("heatingType", "Recessed stone fireplace + electric winter blankets"),
								Map.entry("powerBackup", "10 kVA solar inverter + DG backup"),
								Map.entry("networkStrength", "100 Mbps Fiber + Jio 5G"),
								Map.entry("regionGroup", "Kumaon"),
								Map.entry("checkInTime", "14:00 IST"),
								Map.entry("checkOutTime", "11:00 IST"),
								Map.entry("petsPolicy", "Well-behaved pets welcome on terraced cedar lawn"),
								Map.entry("cancellationPolicy", "STANDARD_14_7")),
						List.of("Hand-dressed Kumaoni stone facade in cedar forest", "Sunlit stone courtyard overlooking Binsar valley",
								"Teak reading loft", "Himalayan hearth dining room", "Twilight ridge veranda")),
				new SeedVilla(
						"Deodar Crest Nainital",
						"deodar-crest-nainital",
						"Nainital",
						"Ayarpatta Slope, Upper Tallital Ridge, Nainital, Uttarakhand 263002",
						new BigDecimal("29.380300"),
						new BigDecimal("79.463600"),
						true,
						new BigDecimal("15000.00"),
						"owner.nainital@homestay.local",
						"Nainital Ridge Host",
						"+919700000201",
						"Deodar Crest Full Estate (3 Suites)",
						new BigDecimal("24000.00"),
						new BigDecimal("28500.00"),
						List.of(
								new SeedRoom("Ayarpatta Pine Suite", new BigDecimal("8500.00"), new BigDecimal("10500.00")),
								new SeedRoom("Naini Lake Panorama Suite", new BigDecimal("9200.00"), new BigDecimal("11200.00")),
								new SeedRoom("Oakwood Attic Loft", new BigDecimal("7400.00"), new BigDecimal("9000.00"))),
						List.of("Lake View", "Wood-Burning Fireplace", "Deodar Forest", "Chef on Call",
								"Bonfire Lawn", "Pet-Friendly", "High-Speed Fiber Wi-Fi"),
						Map.of(
								"altitudeFt", 6850,
								"nearestHubDrive", "1h 15m from Kathgodam Railway Station (36 km)",
								"roadAccess", "Steep ridge approach; Tallital chauffeur pickup available",
								"heatingType", "Wood-burning fireplace + oil-filled room heaters",
								"powerBackup", "15 kVA silent acoustic inverter backup",
								"networkStrength", "150 Mbps Fiber broadband + dual-SIM LTE",
								"regionGroup", "Kumaon",
								"checkInTime", "14:00 IST",
								"checkOutTime", "11:00 IST",
								"cancellationPolicy", "STANDARD_14_7"),
						List.of("Stone gable villa wrapped in deodar canopy", "Terraced lake-view bonfire lawn",
								"Heated glasshouse living salon", "Ayarpatta oak master suite", "Dusk ridge deck")),
				new SeedVilla(
						"Cloudmist Manor Mussoorie",
						"cloudmist-manor-mussoorie",
						"Mussoorie",
						"Sisters Bazaar Upper Loop, Landour Cantt, Mussoorie, Uttarakhand 248179",
						new BigDecimal("30.460800"),
						new BigDecimal("78.097500"),
						true,
						new BigDecimal("16000.00"),
						"owner.mussoorie@homestay.local",
						"Landour Manor Host",
						"+919700000202",
						"Cloudmist Manor Full Estate (4 Suites)",
						new BigDecimal("27500.00"),
						new BigDecimal("32000.00"),
						List.of(
								new SeedRoom("Doon Valley Glass Master Suite", new BigDecimal("9800.00"), new BigDecimal("11800.00")),
								new SeedRoom("Landour Cedars Fireplace Suite", new BigDecimal("8200.00"), new BigDecimal("9900.00")),
								new SeedRoom("Ivy Conservatory Suite", new BigDecimal("7600.00"), new BigDecimal("9200.00")),
								new SeedRoom("Mist Garden Attic Studio", new BigDecimal("6900.00"), new BigDecimal("8400.00"))),
						List.of("Valley View", "Glass Conservatory Library", "Cast-Iron Wood Stove",
								"Pet-Friendly", "Sunset Bonfire Deck", "Chef on Call", "High-Speed Fiber Wi-Fi"),
						Map.of(
								"altitudeFt", 7400,
								"nearestHubDrive", "1h 45m from Dehradun Airport (58 km)",
								"roadAccess", "Landour Cantt pass coordinated; SUV recommended",
								"heatingType", "Cast-iron Jotul wood stove + winter woollens",
								"powerBackup", "8 kVA silent inverter + solar water heating",
								"networkStrength", "100 Mbps Fiber Wi-Fi + Airtel 4G/5G",
								"regionGroup", "Garhwal",
								"checkInTime", "14:00 IST",
								"checkOutTime", "11:00 IST",
								"cancellationPolicy", "STANDARD_14_7"),
						List.of("Landour stone conservatory manor", "Glass library reading hall",
								"Cast-iron hearth lounge", "Cloud-line cedar veranda", "Upper valley master bedroom")),
				new SeedVilla(
						"Ganga Vanam Sanctuary",
						"ganga-vanam-rishikesh",
						"Rishikesh",
						"Lower Shivpuri River Bend, Badrinath Highway, Rishikesh, Uttarakhand 249192",
						new BigDecimal("30.138400"),
						new BigDecimal("78.389500"),
						false,
						new BigDecimal("14000.00"),
						"owner.rishikesh@homestay.local",
						"Rishikesh Sanctuary Host",
						"+919700000203",
						"Ganga Vanam Full Sanctuary (3 Suites)",
						new BigDecimal("22500.00"),
						new BigDecimal("27000.00"),
						List.of(
								new SeedRoom("Alaknanda Riverfront Suite", new BigDecimal("8400.00"), new BigDecimal("10200.00")),
								new SeedRoom("Frangipani Plunge Courtyard Suite", new BigDecimal("7900.00"), new BigDecimal("9600.00")),
								new SeedRoom("Bamboo Shala Pavilion Room", new BigDecimal("6800.00"), new BigDecimal("8200.00"))),
						List.of("Private Pool", "Ganga Riverfront Access", "Yoga & Meditation Shala",
								"Chef on Call", "High-Speed Fiber Wi-Fi", "Dedicated Caretaker"),
						Map.of(
								"altitudeFt", 1350,
								"nearestHubDrive", "45 mins from Dehradun Airport (32 km)",
								"roadAccess", "Smooth NH-7 approach with shaded riverfront parking",
								"heatingType", "Inverter split HVAC + stone courtyard firebowl",
								"powerBackup", "15 kVA auto-changeover generator + inverter",
								"networkStrength", "120 Mbps Fiber Wi-Fi (quiet workation gazebo)",
								"regionGroup", "Garhwal",
								"checkInTime", "13:00 IST",
								"checkOutTime", "10:30 IST",
								"cancellationPolicy", "STANDARD_14_7"),
						List.of("Multi-pavilion stone sanctuary beside the Ganga", "Jade infinity plunge pool",
								"Riverfront master suite", "Bamboo meditation pavilion", "Lantern riverside pergola")));
	}

	private record SeedRoom(String name, BigDecimal weekdayPrice, BigDecimal weekendPrice) {
	}

	private record SeedVilla(
			String name,
			String slug,
			String city,
			String address,
			BigDecimal latitude,
			BigDecimal longitude,
			boolean gstRegistered,
			BigDecimal securityDeposit,
			String ownerEmail,
			String ownerName,
			String ownerPhone,
			String villaUnitName,
			BigDecimal villaWeekdayPrice,
			BigDecimal villaWeekendPrice,
			List<SeedRoom> rooms,
			List<String> amenities,
			Map<String, Object> policies,
			List<String> captions) {
	}
}
