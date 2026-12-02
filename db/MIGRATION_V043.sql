-- ============================================================================
-- MIGRATION_V043 — notification_log: which provider sent each email
--
-- Email is moving from Google Apps Script (GmailApp) to Azure Communication
-- Services. During the cutover both can be live (EMAIL_TRANSPORT setting), so
-- each row records who delivered it, plus ACS's operation id — the handle to
-- trace a "never arrived" complaint in Azure's delivery logs.
--
-- Both columns are NULLable: older rows predate them, and GAS returns no id.
-- The webapp tolerates this migration not having run yet (it retries the
-- insert without the columns), so code and SQL can ship in either order.
-- Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'notification_log'
             AND COLUMN_NAME = 'provider');
SET @sql = IF(@c = 0,
    'ALTER TABLE notification_log ADD COLUMN provider VARCHAR(10) NULL AFTER error',
    "SELECT 'notification_log.provider already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'notification_log'
             AND COLUMN_NAME = 'provider_message_id');
SET @sql = IF(@c = 0,
    'ALTER TABLE notification_log ADD COLUMN provider_message_id VARCHAR(64) NULL AFTER provider',
    "SELECT 'notification_log.provider_message_id already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V043', 'notification_log.provider + provider_message_id (GAS to ACS email cutover)', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
