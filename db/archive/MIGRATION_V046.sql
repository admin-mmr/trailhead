-- ============================================================================
-- MIGRATION_V046 — gala: youth ticket (age 5 to under 18) at half price
--
-- Each guest on the form now picks an age group:
--   under 5        — no registration needed (the form says so; never stored)
--   5 to under 18  — youth ticket, gala_events.youth_price ($30)
--   18 and over    — unchanged: member / non-member price
-- A youth ticket is stored as gala_attendees.price_type = 'youth'; checkout
-- re-pricing keeps it youth. Existing rows are untouched.
-- Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'youth_price');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN youth_price DECIMAL(10,2) NOT NULL DEFAULT 30.00 AFTER nonmember_price',
    "SELECT 'gala_events.youth_price already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_attendees'
             AND COLUMN_NAME = 'price_type'
             AND COLUMN_TYPE LIKE '%youth%');
SET @sql = IF(@c = 0,
    "ALTER TABLE gala_attendees MODIFY COLUMN price_type ENUM('member','nonmember','youth') COLLATE utf8mb4_unicode_ci NOT NULL",
    "SELECT 'gala_attendees.price_type already has youth' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V046', 'gala youth ticket: gala_events.youth_price + price_type youth', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
