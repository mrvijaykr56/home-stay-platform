package com.homestay.pricing.repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.homestay.pricing.entity.TaxRuleEntity;

public interface TaxRuleRepository extends JpaRepository<TaxRuleEntity, UUID> {

	List<TaxRuleEntity> findAllByOrderByEffectiveFromDescMinNightlyTariffAsc();

	@Query("""
			SELECT t FROM TaxRuleEntity t
			WHERE t.effectiveFrom <= :effectiveTo
			  AND (t.effectiveTo IS NULL OR t.effectiveTo >= :effectiveFrom)
			  AND t.minNightlyTariff <= :maxTariff
			  AND (t.maxNightlyTariff IS NULL OR t.maxNightlyTariff >= :minTariff)
			""")
	List<TaxRuleEntity> findOverlappingSlabs(
			@Param("minTariff") BigDecimal minTariff,
			@Param("maxTariff") BigDecimal maxTariff,
			@Param("effectiveFrom") LocalDate effectiveFrom,
			@Param("effectiveTo") LocalDate effectiveTo);

	@Query("""
			SELECT t FROM TaxRuleEntity t
			WHERE t.id <> :excludeId
			  AND t.effectiveFrom <= :effectiveTo
			  AND (t.effectiveTo IS NULL OR t.effectiveTo >= :effectiveFrom)
			  AND t.minNightlyTariff <= :maxTariff
			  AND (t.maxNightlyTariff IS NULL OR t.maxNightlyTariff >= :minTariff)
			""")
	List<TaxRuleEntity> findOverlappingSlabsExcludingId(
			@Param("excludeId") UUID excludeId,
			@Param("minTariff") BigDecimal minTariff,
			@Param("maxTariff") BigDecimal maxTariff,
			@Param("effectiveFrom") LocalDate effectiveFrom,
			@Param("effectiveTo") LocalDate effectiveTo);

	@Query("""
			SELECT t FROM TaxRuleEntity t
			WHERE t.effectiveFrom <= :stayDate
			  AND (t.effectiveTo IS NULL OR t.effectiveTo >= :stayDate)
			  AND t.minNightlyTariff <= :nightlyTariff
			  AND (t.maxNightlyTariff IS NULL OR t.maxNightlyTariff >= :nightlyTariff)
			ORDER BY t.effectiveFrom DESC, t.minNightlyTariff DESC
			""")
	List<TaxRuleEntity> findMatchingRules(
			@Param("stayDate") LocalDate stayDate,
			@Param("nightlyTariff") BigDecimal nightlyTariff);

	default Optional<TaxRuleEntity> findActiveRule(LocalDate stayDate, BigDecimal nightlyTariff) {
		return findMatchingRules(stayDate, nightlyTariff).stream().findFirst();
	}
}
