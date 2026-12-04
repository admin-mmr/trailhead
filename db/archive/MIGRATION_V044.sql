-- ============================================================================
-- MIGRATION_V044 — gala: cancel a registration or remove guests, with refunds
--
-- Decided 12-04: a paid registrant may cancel the whole registration or remove
-- some guests until the event's cancel deadline. Tickets are refunded to the
-- card minus a flat $5 processing fee per cancellation; the extra contribution
-- (donation) is never refunded.
--
--   gala_events.cancel_deadline  UTC DATETIME; NULL = cancellations OFF (the
--                                default, so nothing changes until an admin
--                                sets a date in /admin/gala)
--   gala_attendees.cancelled_at  UTC DATETIME; NULL = attending. Rows are kept
--                                (never deleted) so the money trail survives.
--   gala_refunds                 one row per Stripe refund (per paid order /
--                                payment intent). Written 'pending' BEFORE
--                                Stripe is called, so a refund that fails
--                                after the seat was released is visible and
--                                can be retried from /admin/gala.
--
-- Refunds are NOT written to `payments` (chk_payments_amount_nonnegative
-- forbids negative rows); finance reads gala_refunds for the net.
-- Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_events'
             AND COLUMN_NAME = 'cancel_deadline');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_events ADD COLUMN cancel_deadline DATETIME NULL AFTER registration_closes_at',
    "SELECT 'gala_events.cancel_deadline already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_attendees'
             AND COLUMN_NAME = 'cancelled_at');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_attendees ADD COLUMN cancelled_at DATETIME NULL AFTER price',
    "SELECT 'gala_attendees.cancelled_at already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS gala_refunds (
  id                 INT NOT NULL AUTO_INCREMENT,
  event_id           INT NOT NULL,
  root_order_id      VARCHAR(20) NOT NULL,
  order_id           VARCHAR(20) NOT NULL,
  payment_intent_id  VARCHAR(100) NULL,
  kind               ENUM('remove_guests','cancel_all') NOT NULL,
  people             INT NOT NULL,
  gross              DECIMAL(10,2) NOT NULL,
  fee                DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  amount             DECIMAL(10,2) NOT NULL,
  status             ENUM('pending','succeeded','failed','simulated','none') NOT NULL DEFAULT 'pending',
  stripe_refund_id   VARCHAR(100) NULL,
  error              VARCHAR(500) NULL,
  requested_by       VARCHAR(40) NOT NULL,
  created_at         DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_gala_refunds_event (event_id, status),
  KEY idx_gala_refunds_root (root_order_id),
  CONSTRAINT fk_gala_refunds_event FOREIGN KEY (event_id) REFERENCES gala_events (id),
  CONSTRAINT fk_gala_refunds_order FOREIGN KEY (order_id) REFERENCES gala_orders (order_id),
  CONSTRAINT chk_gala_refunds_amount CHECK (amount >= 0 AND fee >= 0 AND amount + fee <= gross)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Self-registration (required — prevents re-run) ───────────────────────────
INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V044', 'gala cancellations: events.cancel_deadline, attendees.cancelled_at, gala_refunds', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
