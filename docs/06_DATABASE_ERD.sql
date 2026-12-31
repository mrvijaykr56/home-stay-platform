-- =============================================================================
-- Document 6: Audited PostgreSQL 16/17 Database Schema (16 Core Tables)
-- Incorporates all 7 cross-document audit fixes:
--   1. Leaf-Unit Blocking (only physical ROOM units in availability_blocks)
--   2. property_media, meal_plans, and coupons tables
--   3. Dynamic tax_rules table (no hardcoded GST slabs)
--   4. Transactional outbox_events table (no RabbitMQ dual-write bugs)
--   5. Source-aware hold TTL & payment_link_url for WHATSAPP bookings
--   6. Sequential FY invoices & traceable booking_refunds tables
--   7. Append-only payout_ledger with REFUND_ADJUSTMENT support
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Users & Role-Based Access
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE,
    phone VARCHAR(20) UNIQUE NOT NULL,
    password_hash TEXT,
    role VARCHAR(20) NOT NULL CHECK (role IN ('GUEST', 'OWNER', 'CARETAKER', 'ADMIN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Properties
CREATE TABLE properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id),
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(160) UNIQUE NOT NULL,
    city VARCHAR(80) NOT NULL,
    state VARCHAR(80) NOT NULL,
    address TEXT NOT NULL,
    latitude NUMERIC(9,6),
    longitude NUMERIC(9,6),
    gst_registered BOOLEAN NOT NULL DEFAULT FALSE,
    gstin VARCHAR(20),
    commission_pct NUMERIC(5,2) NOT NULL DEFAULT 25.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
    security_deposit_default NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
    policies JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Property Caretaker Assignments (RBAC scoping)
CREATE TABLE property_caretakers (
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    caretaker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (property_id, caretaker_id)
);

-- 4. Property Media (Public Cloudflare R2 Gallery)
CREATE TABLE property_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    r2_key TEXT NOT NULL,
    cdn_url TEXT NOT NULL,
    caption VARCHAR(200),
    display_order INT NOT NULL DEFAULT 0,
    is_hero BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Parent-Child Bookable Units (Entire Villa vs. Physical Rooms)
CREATE TABLE units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    parent_unit_id UUID REFERENCES units(id) ON DELETE CASCADE, -- NULL = ENTIRE_VILLA; non-NULL = child ROOM
    name VARCHAR(120) NOT NULL,
    unit_type VARCHAR(20) NOT NULL CHECK (unit_type IN ('ENTIRE_VILLA', 'ROOM')),
    base_guests INT NOT NULL CHECK (base_guests > 0),
    max_guests INT NOT NULL CHECK (max_guests >= base_guests),
    weekday_price NUMERIC(10,2) NOT NULL CHECK (weekday_price >= 0),
    weekend_price NUMERIC(10,2) NOT NULL CHECK (weekend_price >= 0),
    extra_guest_price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (extra_guest_price >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 6. Meal Plans (High-Margin Ancillary Upsells)
CREATE TABLE meal_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL, -- e.g., 'All Meals (Breakfast, Lunch, Hi-Tea, Dinner)'
    veg_adult_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    non_veg_adult_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    child_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 7. Seasonal & Festival Pricing Overrides
CREATE TABLE pricing_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    override_dates DATERANGE NOT NULL,
    nightly_price NUMERIC(10,2) NOT NULL CHECK (nightly_price >= 0),
    min_nights INT NOT NULL DEFAULT 1 CHECK (min_nights >= 1),
    label VARCHAR(80), -- e.g., 'Diwali Long Weekend', 'New Year Eve'
    EXCLUDE USING gist (unit_id WITH =, override_dates WITH &&)
);

-- 8. Promotional Coupons
CREATE TABLE coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) UNIQUE NOT NULL,
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FLAT')),
    discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value > 0),
    max_discount NUMERIC(10,2),
    min_booking_value NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    usage_limit INT,
    used_count INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (valid_until > valid_from)
);

-- 9. Dynamic Indian GST Tax Rules (No Hardcoded Slabs)
CREATE TABLE tax_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_nightly_tariff NUMERIC(10,2) NOT NULL,
    max_nightly_tariff NUMERIC(10,2), -- NULL = unbounded upper slab
    gst_pct NUMERIC(5,2) NOT NULL CHECK (gst_pct >= 0 AND gst_pct <= 100),
    effective_from DATE NOT NULL,
    effective_to DATE,
    description VARCHAR(150) NOT NULL
);

-- 10. Bookings
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_code VARCHAR(20) UNIQUE NOT NULL,
    idempotency_key VARCHAR(80) UNIQUE,
    property_id UUID NOT NULL REFERENCES properties(id),
    unit_id UUID NOT NULL REFERENCES units(id), -- Can be ENTIRE_VILLA or individual ROOM
    guest_id UUID NOT NULL REFERENCES users(id),
    meal_plan_id UUID REFERENCES meal_plans(id),
    coupon_id UUID REFERENCES coupons(id),
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    adults INT NOT NULL CHECK (adults > 0),
    children INT NOT NULL DEFAULT 0 CHECK (children >= 0),
    pets INT NOT NULL DEFAULT 0 CHECK (pets >= 0),
    status VARCHAR(20) NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
    source VARCHAR(20) NOT NULL DEFAULT 'DIRECT' CHECK (source IN ('DIRECT', 'WHATSAPP', 'OTA')),
    hold_ttl_minutes INT NOT NULL DEFAULT 10 CHECK (hold_ttl_minutes BETWEEN 5 AND 1440),
    base_tariff NUMERIC(10,2) NOT NULL,
    extra_guest_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    meal_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    gst_amount NUMERIC(10,2) NOT NULL,
    security_deposit NUMERIC(10,2) NOT NULL DEFAULT 0.00, -- Separate non-taxable liability
    total_payable NUMERIC(10,2) NOT NULL,
    razorpay_order_id VARCHAR(80),
    razorpay_payment_id VARCHAR(80) UNIQUE,
    payment_link_url TEXT,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (check_out > check_in)
);

-- 11. Leaf-Unit Availability Blocks (ONLY physical ROOM units are inserted here)
-- Half-open '[check_in, check_out)' range allows same-day checkout/check-in turnover.
CREATE TABLE availability_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    stay_dates DATERANGE NOT NULL,
    block_type VARCHAR(20) NOT NULL CHECK (block_type IN ('BOOKING', 'OWNER_BLOCK', 'MAINTENANCE')),
    booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
    reason VARCHAR(200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    EXCLUDE USING gist (unit_id WITH =, stay_dates WITH &&)
);

-- 12. Guest KYC Records (Stored in PRIVATE Cloudflare R2 bucket)
CREATE TABLE guest_kyc (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    guest_name VARCHAR(120) NOT NULL,
    id_type VARCHAR(30) NOT NULL CHECK (id_type IN ('AADHAAR', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID')),
    is_foreign_national BOOLEAN NOT NULL DEFAULT FALSE,
    document_r2_key TEXT NOT NULL,
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Sequential Financial-Year GST Invoices
CREATE TABLE invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    invoice_number VARCHAR(40) UNIQUE NOT NULL, -- e.g., INV/2026-27/00001
    invoice_type VARCHAR(30) NOT NULL CHECK (invoice_type IN ('GUEST_ACCOMMODATION', 'OWNER_COMMISSION_B2B', 'CREDIT_NOTE')),
    financial_year VARCHAR(10) NOT NULL, -- e.g., '2026-27'
    taxable_amount NUMERIC(10,2) NOT NULL,
    gst_amount NUMERIC(10,2) NOT NULL,
    total_amount NUMERIC(10,2) NOT NULL,
    pdf_r2_key TEXT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Traceable Cancellation Refunds
CREATE TABLE booking_refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    cancellation_tier VARCHAR(40) NOT NULL, -- e.g., 'FULL_GT_14D', 'HALF_7_TO_14D', 'NONE_LT_7D'
    refund_amount NUMERIC(10,2) NOT NULL CHECK (refund_amount >= 0),
    razorpay_refund_id VARCHAR(80) UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED', 'PROCESSED', 'FAILED')),
    initiated_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Immutable Append-Only Payout Ledger
CREATE TABLE payout_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    owner_id UUID NOT NULL REFERENCES users(id),
    entry_type VARCHAR(25) NOT NULL DEFAULT 'BOOKING' CHECK (entry_type IN ('BOOKING', 'REFUND_ADJUSTMENT')),
    gross_tariff NUMERIC(10,2) NOT NULL,
    meal_revenue NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    platform_commission NUMERIC(10,2) NOT NULL,
    gst_on_commission NUMERIC(10,2) NOT NULL,
    tcs_deducted NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    net_owner_payout NUMERIC(10,2) NOT NULL,
    settlement_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (settlement_status IN ('PENDING', 'SETTLED')),
    settlement_reference VARCHAR(100),
    settled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Transactional Outbox Events (Zero Dual-Write Failures)
CREATE TABLE outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(50) NOT NULL, -- e.g., 'BOOKING', 'REFUND'
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(80) NOT NULL, -- e.g., 'BOOKING_CONFIRMED', 'BOOKING_CANCELLED'
    payload JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
    retry_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);

-- Performance Indexes
CREATE INDEX idx_properties_city_pub ON properties(city) WHERE is_published = TRUE;
CREATE INDEX idx_units_property_parent ON units(property_id, parent_unit_id);
CREATE INDEX idx_bookings_dates_status ON bookings(property_id, check_in, check_out, status);
CREATE INDEX idx_bookings_pending_expiry ON bookings(expires_at) WHERE status = 'PENDING';
CREATE INDEX idx_payout_owner_status ON payout_ledger(owner_id, settlement_status, created_at);
CREATE INDEX idx_outbox_pending ON outbox_events(created_at) WHERE status = 'PENDING';
