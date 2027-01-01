-- =============================================================================
-- V5__offline_payment_reference.sql — Offline / Concierge booking settlement tracking
-- =============================================================================

ALTER TABLE bookings
    ADD COLUMN offline_payment_reference VARCHAR(120),
    ADD COLUMN offline_confirmed_by UUID REFERENCES users(id),
    ADD COLUMN offline_confirmed_at TIMESTAMPTZ;
