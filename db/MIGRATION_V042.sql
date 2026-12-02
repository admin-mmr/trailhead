-- ============================================================================
-- MIGRATION_V042 — optional email per gala attendee
--
-- After payment the full confirmation goes to everyone in the group, not just
-- the registrant. Guests may now give an email on the form; a club member who
-- leaves it blank is still reached at the address on file (by verified
-- MemberID). NULL = no address given. Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_attendees'
             AND COLUMN_NAME = 'email');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_attendees ADD COLUMN email VARCHAR(255) NULL AFTER last_name',
    "SELECT 'gala_attendees.email already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Self-registration (required — prevents re-run) ───────────────────────────
INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V042', 'gala_attendees.email (optional) for group confirmation emails', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
