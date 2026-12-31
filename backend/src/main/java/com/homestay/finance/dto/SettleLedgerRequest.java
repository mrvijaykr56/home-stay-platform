package com.homestay.finance.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SettleLedgerRequest(
		@NotBlank @Size(max = 100) String settlementReference) {
}
