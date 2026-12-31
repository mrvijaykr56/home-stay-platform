package com.homestay.finance.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.booking.repository.BookingRepository;
import com.homestay.booking.service.OwnerPortalService;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.catalog.repository.PropertyRepository;
import com.homestay.common.auth.UserEntity;
import com.homestay.common.auth.UserRepository;
import com.homestay.common.auth.UserRole;
import com.homestay.common.exception.ForbiddenException;
import com.homestay.common.security.AuthenticatedUser;
import com.homestay.finance.dto.OwnerPayoutSummaryResponse;
import com.homestay.finance.dto.PayoutLedgerEntryDto;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.homestay.finance.entity.PayoutLedgerEntity;
import com.homestay.finance.enums.SettlementStatus;
import com.homestay.finance.repository.PayoutLedgerRepository;

@Service
public class OwnerPayoutService {

	private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

	private final PayoutLedgerRepository ledgerRepository;
	private final BookingRepository bookingRepository;
	private final PropertyRepository propertyRepository;
	private final UserRepository userRepository;

	public OwnerPayoutService(
			PayoutLedgerRepository ledgerRepository,
			BookingRepository bookingRepository,
			PropertyRepository propertyRepository,
			UserRepository userRepository) {
		this.ledgerRepository = ledgerRepository;
		this.bookingRepository = bookingRepository;
		this.propertyRepository = propertyRepository;
		this.userRepository = userRepository;
	}

	@Transactional(readOnly = true)
	public OwnerPayoutSummaryResponse getOwnerPayouts(
			UUID requestedOwnerId,
			String monthParam,
			AuthenticatedUser actor) {
		UUID targetOwnerId;
		if (actor.role() == UserRole.OWNER) {
			if (requestedOwnerId != null && !requestedOwnerId.equals(actor.userId())) {
				throw new ForbiddenException("OWNER_PAYOUT_ACCESS_DENIED",
						"Homeowners cannot access another owner's payout ledger");
			}
			targetOwnerId = actor.userId();
		}
		else {
			targetOwnerId = requestedOwnerId != null ? requestedOwnerId : actor.userId();
		}

		List<PayoutLedgerEntity> rows;
		String monthLabel = "ALL";
		if (monthParam != null && !monthParam.isBlank()) {
			YearMonth ym = OwnerPortalService.parseMonthOrCurrent(monthParam);
			monthLabel = ym.toString();
			Instant start = ym.atDay(1).atStartOfDay(IST).toInstant();
			Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();
			rows = ledgerRepository.findByOwnerIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(
					targetOwnerId, start, end);
		}
		else {
			rows = ledgerRepository.findByOwnerIdOrderByCreatedAtDesc(targetOwnerId);
		}

		List<PayoutLedgerEntryDto> entryDtos = enrichLedgerEntries(rows);
		BigDecimal gross = ZERO;
		BigDecimal meals = ZERO;
		BigDecimal comm = ZERO;
		BigDecimal gstComm = ZERO;
		BigDecimal tcs = ZERO;
		BigDecimal net = ZERO;
		BigDecimal settled = ZERO;
		BigDecimal pending = ZERO;

		for (PayoutLedgerEntryDto row : entryDtos) {
			gross = gross.add(row.grossTariff());
			meals = meals.add(row.mealRevenue());
			comm = comm.add(row.platformCommission());
			gstComm = gstComm.add(row.gstOnCommission());
			tcs = tcs.add(row.tcsDeducted());
			net = net.add(row.netOwnerPayout());
			if (row.settlementStatus() == SettlementStatus.SETTLED) {
				settled = settled.add(row.netOwnerPayout());
			}
			else {
				pending = pending.add(row.netOwnerPayout());
			}
		}

		return new OwnerPayoutSummaryResponse(
				targetOwnerId,
				monthLabel,
				gross.setScale(2, RoundingMode.HALF_UP),
				meals.setScale(2, RoundingMode.HALF_UP),
				comm.setScale(2, RoundingMode.HALF_UP),
				gstComm.setScale(2, RoundingMode.HALF_UP),
				tcs.setScale(2, RoundingMode.HALF_UP),
				net.setScale(2, RoundingMode.HALF_UP),
				settled.setScale(2, RoundingMode.HALF_UP),
				pending.setScale(2, RoundingMode.HALF_UP),
				entryDtos);
	}

	@Transactional(readOnly = true)
	public String exportCsv(UUID requestedOwnerId, String monthParam, AuthenticatedUser actor) {
		OwnerPayoutSummaryResponse summary = getOwnerPayouts(requestedOwnerId, monthParam, actor);
		StringBuilder sb = new StringBuilder();
		sb.append("Booking Code,Property,Entry Type,Gross Tariff,Meal Revenue,Platform Commission,GST on Commission,TCS Deducted,Net Owner Payout,Settlement Status,Settlement Reference,Created At\n");
		for (PayoutLedgerEntryDto e : summary.entries()) {
			sb.append(csv(e.bookingCode())).append(',')
					.append(csv(e.propertyName())).append(',')
					.append(e.entryType()).append(',')
					.append(e.grossTariff()).append(',')
					.append(e.mealRevenue()).append(',')
					.append(e.platformCommission()).append(',')
					.append(e.gstOnCommission()).append(',')
					.append(e.tcsDeducted()).append(',')
					.append(e.netOwnerPayout()).append(',')
					.append(e.settlementStatus()).append(',')
					.append(csv(e.settlementReference())).append(',')
					.append(e.createdAt()).append('\n');
		}
		return sb.toString();
	}

	@Transactional(readOnly = true)
	public byte[] exportPdf(UUID requestedOwnerId, String monthParam, AuthenticatedUser actor) {
		OwnerPayoutSummaryResponse summary = getOwnerPayouts(requestedOwnerId, monthParam, actor);
		try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
			PDPage page = new PDPage(PDRectangle.A4);
			doc.addPage(page);
			PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
			PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

			try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
				float y = 780f;
				writePdfLine(cs, bold, 15, 50, y, "Homeowner Payout Statement (" + summary.month() + ")");
				y -= 24f;
				writePdfLine(cs, regular, 10, 50, y,
						"Gross Tariff: INR " + summary.totalGrossTariff() + " | Meals: INR " + summary.totalMealRevenue());
				y -= 16f;
				writePdfLine(cs, regular, 10, 50, y,
						"Commission: INR " + summary.totalCommission()
								+ " | GST on Comm: INR " + summary.totalGstOnCommission()
								+ " | Sec 52 TCS: INR " + summary.totalTcsDeducted());
				y -= 16f;
				writePdfLine(cs, bold, 11, 50, y,
						"Net Owner Payout: INR " + summary.totalNetPayout()
								+ " (Settled: " + summary.settledPayout() + ", Pending: " + summary.pendingPayout() + ")");
				y -= 24f;
				for (PayoutLedgerEntryDto e : summary.entries()) {
					if (y < 60f) {
						break;
					}
					writePdfLine(cs, regular, 9, 50, y,
							e.bookingCode() + " | " + e.entryType() + " | Net: INR "
									+ e.netOwnerPayout() + " | " + e.settlementStatus());
					y -= 14f;
				}
			}
			doc.save(out);
			return out.toByteArray();
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to render owner payout PDF", ex);
		}
	}

	private static void writePdfLine(PDPageContentStream cs, PDType1Font font, float size, float x, float y, String text)
			throws IOException {
		cs.beginText();
		cs.setFont(font, size);
		cs.newLineAtOffset(x, y);
		StringBuilder clean = new StringBuilder(text.length());
		for (int i = 0; i < text.length(); i++) {
			char c = text.charAt(i);
			clean.append((c >= 0x20 && c <= 0x7E) ? c : ' ');
		}
		cs.showText(clean.toString());
		cs.endText();
	}

	public List<PayoutLedgerEntryDto> enrichLedgerEntries(List<PayoutLedgerEntity> rows) {
		if (rows.isEmpty()) {
			return List.of();
		}
		List<UUID> bookingIds = rows.stream().map(PayoutLedgerEntity::getBookingId).distinct().toList();
		Map<UUID, BookingEntity> bookingMap = bookingRepository.findAllById(bookingIds).stream()
				.collect(Collectors.toMap(BookingEntity::getId, Function.identity()));

		List<UUID> propIds = bookingMap.values().stream().map(BookingEntity::getPropertyId).distinct().toList();
		Map<UUID, PropertyEntity> propMap = propertyRepository.findAllById(propIds).stream()
				.collect(Collectors.toMap(PropertyEntity::getId, Function.identity()));

		List<UUID> ownerIds = rows.stream().map(PayoutLedgerEntity::getOwnerId).distinct().toList();
		Map<UUID, UserEntity> ownerMap = userRepository.findAllById(ownerIds).stream()
				.collect(Collectors.toMap(UserEntity::getId, Function.identity()));

		return rows.stream().map(r -> {
			BookingEntity booking = bookingMap.get(r.getBookingId());
			PropertyEntity prop = booking != null ? propMap.get(booking.getPropertyId()) : null;
			UserEntity owner = ownerMap.get(r.getOwnerId());
			return new PayoutLedgerEntryDto(
					r.getId(),
					r.getBookingId(),
					booking != null ? booking.getBookingCode() : "",
					r.getOwnerId(),
					owner != null ? owner.getFullName() : "Owner",
					prop != null ? prop.getName() : "Property",
					prop != null ? prop.getGstin() : null,
					r.getEntryType(),
					r.getGrossTariff(),
					r.getMealRevenue(),
					r.getPlatformCommission(),
					r.getGstOnCommission(),
					r.getTcsDeducted(),
					r.getNetOwnerPayout(),
					r.getSettlementStatus(),
					r.getSettlementReference(),
					r.getSettledAt(),
					r.getCreatedAt());
		}).toList();
	}

	public static String csv(String value) {
		if (value == null) {
			return "";
		}
		String sanitized = value;
		if (!sanitized.isEmpty()) {
			char first = sanitized.charAt(0);
			if (first == '=' || first == '+' || first == '-' || first == '@'
					|| first == '\t' || first == '\r' || first == '\n') {
				sanitized = "'" + sanitized;
			}
		}
		if (sanitized.contains(",") || sanitized.contains("\"")
				|| sanitized.contains("\n") || sanitized.contains("\r")) {
			return "\"" + sanitized.replace("\"", "\"\"") + "\"";
		}
		return sanitized;
	}
}
