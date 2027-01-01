-- =============================================================================
-- V4__reviews_and_shortlists.sql — Verified guest reviews and shareable group shortlists
-- =============================================================================

CREATE TABLE property_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    booking_id UUID UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
    guest_id UUID REFERENCES users(id) ON DELETE SET NULL,
    guest_display_name VARCHAR(100) NOT NULL,
    overall_rating INT NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
    caretaker_score INT NOT NULL CHECK (caretaker_score BETWEEN 1 AND 5),
    cleanliness_score INT NOT NULL CHECK (cleanliness_score BETWEEN 1 AND 5),
    connectivity_score INT NOT NULL CHECK (connectivity_score BETWEEN 1 AND 5),
    warmth_score INT NOT NULL CHECK (warmth_score BETWEEN 1 AND 5),
    comment VARCHAR(1200) NOT NULL,
    stay_month VARCHAR(20),
    is_verified_stay BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_property_reviews_property ON property_reviews(property_id, created_at DESC);

CREATE TABLE shared_shortlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    share_token VARCHAR(32) UNIQUE NOT NULL,
    title VARCHAR(120) NOT NULL,
    check_in DATE,
    check_out DATE,
    adults INT NOT NULL DEFAULT 2 CHECK (adults >= 1 AND adults <= 50),
    children INT NOT NULL DEFAULT 0 CHECK (children >= 0 AND children <= 50),
    property_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    votes JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shared_shortlists_token ON shared_shortlists(share_token);
