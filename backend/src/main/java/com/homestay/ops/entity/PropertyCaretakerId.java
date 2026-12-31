package com.homestay.ops.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.UUID;

@Embeddable
public record PropertyCaretakerId(
		@Column(name = "property_id", nullable = false) UUID propertyId,
		@Column(name = "caretaker_id", nullable = false) UUID caretakerId
) implements Serializable {
}
