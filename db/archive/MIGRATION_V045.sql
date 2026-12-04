-- ============================================================================
-- MIGRATION_V045 — gala: add + remove guests in ONE edit, settled as a difference
--
-- Decided 12-04: a paid registrant edits the group once (some guests added,
-- some removed) and settles only the difference:
--   net > 0  → pays the difference by card, no fee; removals happen on payment
--   net = 0  → swap, applied at once, nothing charged
--   net < 0  → refund of the difference minus $5 (only until cancel_deadline)
--
--   gala_order_removals          which paid attendees an edit (a top-up order)
--                                removes when it completes
--   gala_orders.credit_amount    removed tickets' value used to pay for this
--                                order's added guests, so ticket money is not
--                                counted twice: card money = total, and
--                                ticket_total - credit_amount + donation = total
--   gala_refunds.kind 'change'   a refund produced by such an edit
-- Guarded, safe to re-run.
-- ============================================================================

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_orders'
             AND COLUMN_NAME = 'credit_amount');
SET @sql = IF(@c = 0,
    'ALTER TABLE gala_orders ADD COLUMN credit_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER ticket_total',
    "SELECT 'gala_orders.credit_amount already exists' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS gala_order_removals (
  order_id     VARCHAR(20) NOT NULL,
  attendee_id  INT NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (order_id, attendee_id),
  KEY idx_gala_removals_attendee (attendee_id),
  CONSTRAINT fk_gala_removals_order FOREIGN KEY (order_id) REFERENCES gala_orders (order_id) ON DELETE CASCADE,
  CONSTRAINT fk_gala_removals_attendee FOREIGN KEY (attendee_id) REFERENCES gala_attendees (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME = 'gala_refunds'
             AND COLUMN_NAME = 'kind'
             AND COLUMN_TYPE LIKE '%''change''%');
SET @sql = IF(@c = 0,
    "ALTER TABLE gala_refunds MODIFY COLUMN kind ENUM('remove_guests','cancel_all','change') NOT NULL",
    "SELECT 'gala_refunds.kind already has change' AS info");
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Self-registration (required — prevents re-run) ───────────────────────────
INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V045', 'gala one-edit changes: gala_order_removals, orders.credit_amount, refunds.kind change', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
