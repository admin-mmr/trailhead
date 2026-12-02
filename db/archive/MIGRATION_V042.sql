-- ============================================================================
-- MIGRATION_V042 — gala: optional email per attendee + event time/venue/highlights
--
-- After payment the full confirmation goes to everyone in the group, not just
-- the registrant. Guests may now give an email on the form; a club member who
-- leaves it blank is still reached at the address on file (by verified
-- MemberID). NULL = no address given.
--
-- Event details (tester feedback 12-01): start/end time, venue and a link to
-- last year's photos, shown on the page and in the confirmation email. The
-- seed only fills empty values, so a re-run can't overwrite an admin's edit.
-- Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_attendees'
             AND COLUMN_NAME = 'email');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_attendees ADD COLUMN email VARCHAR(255) NULL AFTER last_name',
    "SELECT 'gala_attendees.email already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'start_time');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN start_time TIME NULL AFTER event_date',
    "SELECT 'gala_events.start_time already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'end_time');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN end_time TIME NULL AFTER start_time',
    "SELECT 'gala_events.end_time already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'venue_name');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN venue_name VARCHAR(200) NULL AFTER end_time',
    "SELECT 'gala_events.venue_name already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'venue_address');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN venue_address VARCHAR(300) NULL AFTER venue_name',
    "SELECT 'gala_events.venue_address already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'highlights_url');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN highlights_url VARCHAR(500) NULL AFTER venue_address',
    "SELECT 'gala_events.highlights_url already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE gala_events
   SET start_time = '16:30:00', end_time = '22:30:00',
       venue_name = 'Grand Jade Banquet',
       venue_address = '46-45 Kissena Blvd, Flushing, NY 11355',
       highlights_url = 'https://photos.app.goo.gl/RPP1BQMa5mAQ28dB9'
 WHERE slug IN ('gala-2027', 'gala-2027-test') AND venue_name IS NULL;

-- ── Self-registration (required — prevents re-run) ───────────────────────────
INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V042', 'gala_attendees.email (optional) + gala_events time/venue/highlights', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
