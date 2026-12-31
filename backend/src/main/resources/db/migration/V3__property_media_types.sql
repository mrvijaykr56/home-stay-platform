-- =============================================================================
-- V3__property_media_types.sql — Video walkthroughs & 360° panorama media types
-- =============================================================================

ALTER TABLE property_media
    ADD COLUMN media_type VARCHAR(20) NOT NULL DEFAULT 'IMAGE'
    CHECK (media_type IN ('IMAGE', 'VIDEO', 'PANORAMA_360'));
