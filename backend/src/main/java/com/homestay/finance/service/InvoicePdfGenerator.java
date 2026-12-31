package com.homestay.finance.service;

import com.homestay.booking.entity.BookingEntity;
import com.homestay.catalog.entity.PropertyEntity;
import com.homestay.common.config.PlatformProperties;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.stereotype.Component;
import com.homestay.finance.entity.InvoiceEntity;
import com.homestay.finance.enums.InvoiceType;

@Component
public class InvoicePdfGenerator {

	private final PlatformProperties platformProperties;

	public InvoicePdfGenerator(PlatformProperties platformProperties) {
		this.platformProperties = platformProperties;
	}

	public byte[] generateInvoicePdf(InvoiceEntity invoice, BookingEntity booking, PropertyEntity property) {
		try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
			PDPage page = new PDPage(PDRectangle.A4);
			doc.addPage(page);

			PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
			PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

			try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
				float y = 780f;
				cs.beginText();
				cs.setFont(bold, 16);
				cs.newLineAtOffset(50, y);
				cs.showText(platformProperties.getLegalName());
				cs.endText();

				y -= 20f;
				writeLine(cs, regular, 10, 50, y,
						"GSTIN: " + platformProperties.getGstin() + " | State: " + platformProperties.getState());
				y -= 28f;
				String heading = switch (invoice.getInvoiceType()) {
					case CREDIT_NOTE -> "CREDIT NOTE (" + invoice.getInvoiceType().name() + ")";
					case OWNER_COMMISSION_B2B -> "TAX INVOICE (B2B COMMISSION)";
					case GUEST_ACCOMMODATION -> "TAX INVOICE (" + invoice.getInvoiceType().name() + ")";
				};
				writeLine(cs, bold, 13, 50, y, heading);
				y -= 20f;

				String issuedDate = DateTimeFormatter.ISO_LOCAL_DATE
						.withZone(ZoneId.of("Asia/Kolkata"))
						.format(invoice.getIssuedAt() != null ? invoice.getIssuedAt() : Instant.now());
				String sacCode = invoice.getInvoiceType() == InvoiceType.GUEST_ACCOMMODATION ? "996311" : "998599";

				BigDecimal cgst;
				BigDecimal sgst;
				BigDecimal igst;
				if (invoice.getInvoiceType() == InvoiceType.GUEST_ACCOMMODATION) {
					cgst = booking.getCgstAmount();
					sgst = booking.getSgstAmount();
					igst = booking.getIgstAmount();
				}
				else {
					boolean intra = property.getState() != null
							&& property.getState().trim().equalsIgnoreCase(platformProperties.getState().trim());
					BigDecimal gstVal = invoice.getGstAmount() != null ? invoice.getGstAmount() : BigDecimal.ZERO;
					if (intra) {
						cgst = gstVal.divide(new BigDecimal("2"), 2, RoundingMode.HALF_UP);
						sgst = gstVal.subtract(cgst).setScale(2, RoundingMode.HALF_UP);
						igst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
					}
					else {
						cgst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
						sgst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
						igst = gstVal.setScale(2, RoundingMode.HALF_UP);
					}
				}

				List<String> lines = new ArrayList<>(List.of(
						"Invoice Number: " + invoice.getInvoiceNumber() + " | Issued Date: " + issuedDate,
						"Financial Year: " + invoice.getFinancialYear() + " | SAC Code: " + sacCode,
						"Booking Code: " + booking.getBookingCode(),
						"Property: " + property.getName() + " (" + property.getCity() + ", " + property.getState() + ")",
						"Place of Supply: " + property.getState(),
						"Stay Dates: " + booking.getCheckIn() + " to " + booking.getCheckOut(),
						"Taxable Value: INR " + formatAmount(invoice.getTaxableAmount()),
						"GST Amount: INR " + formatAmount(invoice.getGstAmount())
								+ " (CGST " + formatAmount(cgst)
								+ " / SGST " + formatAmount(sgst)
								+ " / IGST " + formatAmount(igst) + ")",
						"Invoice Total: INR " + formatAmount(invoice.getTotalAmount())
				));
				if (property.getGstin() != null && !property.getGstin().isBlank()) {
					lines.add("Supplier / Homeowner GSTIN: " + property.getGstin());
				}
				if (invoice.getInvoiceType() == InvoiceType.GUEST_ACCOMMODATION) {
					lines.add("Refundable Security Deposit (0.00 GST - Separate Liability): INR "
							+ formatAmount(booking.getSecurityDeposit()));
				}
				for (String line : lines) {
					writeLine(cs, regular, 11, 50, y, line);
					y -= 18f;
				}
			}

			doc.save(out);
			return out.toByteArray();
		}
		catch (IOException ex) {
			throw new IllegalStateException("Failed to render PDF invoice", ex);
		}
	}

	private static void writeLine(PDPageContentStream cs, PDType1Font font, float size, float x, float y, String text)
			throws IOException {
		cs.beginText();
		cs.setFont(font, size);
		cs.newLineAtOffset(x, y);
		cs.showText(sanitizePdfText(text));
		cs.endText();
	}

	private static String sanitizePdfText(String input) {
		if (input == null) {
			return "";
		}
		StringBuilder sb = new StringBuilder(input.length());
		for (int i = 0; i < input.length(); i++) {
			char c = input.charAt(i);
			sb.append((c >= 0x20 && c <= 0x7E) ? c : ' ');
		}
		return sb.toString();
	}

	private static String formatAmount(BigDecimal val) {
		return val != null ? val.toPlainString() : "0.00";
	}
}
