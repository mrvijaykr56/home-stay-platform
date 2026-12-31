-- =============================================================================
-- V2__audit_hardening.sql — Exhaustive Audit Remediation Constraints & Columns
-- =============================================================================

-- 1. Properties & Meal Plans non-negative checks + Jain meal option
ALTER TABLE properties
    ADD CONSTRAINT chk_properties_security_deposit_non_negative
    CHECK (security_deposit_default >= 0);

ALTER TABLE meal_plans
    ADD COLUMN jain_adult_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    ADD CONSTRAINT chk_meal_plans_prices_non_negative
    CHECK (
        veg_adult_price >= 0
        AND non_veg_adult_price >= 0
        AND jain_adult_price >= 0
        AND child_price >= 0
    );

-- 2. Partial unique index ensuring at most one hero photo per property
CREATE UNIQUE INDEX uq_property_media_hero
    ON property_media (property_id)
    WHERE is_hero = TRUE;

-- 3. Case-insensitive unique coupon code index
CREATE UNIQUE INDEX uq_coupons_code_lower
    ON coupons (LOWER(code));

-- 4. Tax rule integrity & non-overlap exclusion constraint
ALTER TABLE tax_rules
    ADD CONSTRAINT chk_tax_rules_tariff_bounds
        CHECK (min_nightly_tariff >= 0 AND (max_nightly_tariff IS NULL OR max_nightly_tariff >= min_nightly_tariff)),
    ADD CONSTRAINT chk_tax_rules_effective_dates
        CHECK (effective_to IS NULL OR effective_to > effective_from),
    ADD CONSTRAINT excl_tax_rules_overlap
        EXCLUDE USING gist (
            numrange(min_nightly_tariff, max_nightly_tariff, '[]') WITH &&,
            daterange(effective_from, effective_to, '[)') WITH &&
        );

-- 5. Bookings audit columns: meal splits, guest_state, payment_link_id, optimistic lock, checkout report
ALTER TABLE bookings
    ADD COLUMN veg_adults INT NOT NULL DEFAULT 0 CHECK (veg_adults >= 0),
    ADD COLUMN non_veg_adults INT NOT NULL DEFAULT 0 CHECK (non_veg_adults >= 0),
    ADD COLUMN jain_adults INT NOT NULL DEFAULT 0 CHECK (jain_adults >= 0),
    ADD COLUMN guest_state VARCHAR(80),
    ADD COLUMN razorpay_payment_link_id VARCHAR(80),
    ADD COLUMN version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN checkout_linen_count INT CHECK (checkout_linen_count IS NULL OR checkout_linen_count >= 0),
    ADD COLUMN checkout_damage_reported BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN checkout_damage_notes TEXT,
    ADD COLUMN checked_out_at TIMESTAMPTZ;

CREATE UNIQUE INDEX uq_bookings_razorpay_order_id
    ON bookings (razorpay_order_id)
    WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX uq_bookings_razorpay_payment_link_id
    ON bookings (razorpay_payment_link_id)
    WHERE razorpay_payment_link_id IS NOT NULL;

CREATE INDEX idx_bookings_unit_active_hold
    ON bookings (unit_id, status, expires_at)
    WHERE status = 'PENDING';

-- 6. Invoice lookup index by (booking_id, invoice_type, issued_at)
CREATE INDEX idx_invoices_booking_type
    ON invoices (booking_id, invoice_type, issued_at);

-- 7. FRRO Form C fields for foreign nationals on guest_kyc
ALTER TABLE guest_kyc
    ADD COLUMN visa_number VARCHAR(80),
    ADD COLUMN visa_document_r2_key TEXT;

-- 8. Persisted Checkout Inspection Photos (private bucket keys)
CREATE TABLE booking_inspection_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    object_key TEXT NOT NULL,
    notes VARCHAR(300),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inspection_photos_booking
    ON booking_inspection_photos (booking_id, created_at);

-- 9. Consumer-side Outbox Idempotency Table (at-least-once RabbitMQ deduplication)
CREATE TABLE processed_outbox_events (
    outbox_id UUID PRIMARY KEY,
    event_type VARCHAR(80) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Append-Only Immutability Trigger on payout_ledger
CREATE OR REPLACE FUNCTION prevent_payout_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'payout_ledger is append-only: DELETE is forbidden';
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
        OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
        OR NEW.entry_type IS DISTINCT FROM OLD.entry_type
        OR NEW.gross_tariff IS DISTINCT FROM OLD.gross_tariff
        OR NEW.meal_revenue IS DISTINCT FROM OLD.meal_revenue
        OR NEW.platform_commission IS DISTINCT FROM OLD.platform_commission
        OR NEW.gst_on_commission IS DISTINCT FROM OLD.gst_on_commission
        OR NEW.tcs_deducted IS DISTINCT FROM OLD.tcs_deducted
        OR NEW.net_owner_payout IS DISTINCT FROM OLD.net_owner_payout
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
        RAISE EXCEPTION 'payout_ledger financial columns are immutable';
    END IF;

    IF OLD.settlement_status = 'SETTLED' AND (
        NEW.settlement_status IS DISTINCT FROM OLD.settlement_status
        OR NEW.settlement_reference IS DISTINCT FROM OLD.settlement_reference
        OR NEW.settled_at IS DISTINCT FROM OLD.settled_at
    ) THEN
        RAISE EXCEPTION 'payout_ledger row is already SETTLED and cannot be modified';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payout_ledger_immutable
    BEFORE UPDATE OR DELETE ON payout_ledger
    FOR EACH ROW
    EXECUTE FUNCTION prevent_payout_ledger_mutation();
