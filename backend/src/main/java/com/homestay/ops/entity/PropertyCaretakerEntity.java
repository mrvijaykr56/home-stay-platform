package com.homestay.ops.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "property_caretakers")
public class PropertyCaretakerEntity {

	@EmbeddedId
	private PropertyCaretakerId id;

	@Column(name = "assigned_at", nullable = false, updatable = false)
	private Instant assignedAt;

	@PrePersist
	void onCreate() {
		if (assignedAt == null) {
			assignedAt = Instant.now();
		}
	}

	public PropertyCaretakerId getId() {
		return id;
	}

	public void setId(PropertyCaretakerId id) {
		this.id = id;
	}

	public Instant getAssignedAt() {
		return assignedAt;
	}

	public void setAssignedAt(Instant assignedAt) {
		this.assignedAt = assignedAt;
	}
}
