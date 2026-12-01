-- ============================================================
-- MIGRATION_V041.sql — Gala registration with Stripe (cart → checkout → paid)
--
-- Replaces the Google Form + Zelle/Venmo + manual reconciliation flow.
-- A registration is a CART (gala_orders) holding attendees (gala_attendees).
-- Nothing counts as registered until Stripe confirms payment:
--
--   draft     editable cart, saved for later, holds no seats
--   checkout  a live Stripe Checkout session; holds seats until it expires
--   paid      registered (set only by the Stripe webhook)
--   waitlist  event was full at checkout; no money taken
--   cancelled admin-only
--
-- Matching is by construction, not by reconciliation: the order id is created
-- BEFORE payment and travels in the Checkout session metadata, so the webhook
-- finds the order directly. Ticket money and the optional extra contribution
-- become two separate `payments` rows (PaymentType 'Gala Ticket' / 'Donation')
-- against one gmail_transactions ledger row, so the donation lands in the same
-- place as every other donation.
--
-- Prices live on the event row (member vs non-member) and are frozen onto each
-- attendee at checkout time. Target server is MySQL 8.4 (Azure). CREATE TABLE
-- IF NOT EXISTS + INSERT IGNORE keep the file safe to re-run.
-- ============================================================

-- ── 1. gala_events ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gala_events (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  slug                  VARCHAR(64)  NOT NULL,
  title_en              VARCHAR(200) NOT NULL,
  title_zh              VARCHAR(200) NULL,
  event_date            DATE         NOT NULL,
  -- last day (New York time, inclusive) on which checkout is allowed
  registration_deadline DATE         NOT NULL,
  capacity              INT          NOT NULL,
  member_price          DECIMAL(10,2) NOT NULL,
  nonmember_price       DECIMAL(10,2) NOT NULL,
  -- guests per order, excluding the registrant
  max_guests            INT          NOT NULL DEFAULT 6,
  status                ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gala_events_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── 2. gala_orders ──────────────────────────────────────────────────────────
-- owner_member_id is set when a signed-in member owns the cart; anonymous
-- carts are reached with a resume token, stored only as a SHA-256 hash.
-- parent_order_id links a top-up order (guests added after paying) to the
-- original registration.
CREATE TABLE IF NOT EXISTS gala_orders (
  order_id             VARCHAR(20)  NOT NULL PRIMARY KEY,
  event_id             INT          NOT NULL,
  parent_order_id      VARCHAR(20)  NULL,
  owner_member_id      VARCHAR(10)  NULL,
  resume_token_hash    CHAR(64)     NULL,
  status               ENUM('draft','checkout','paid','waitlist','cancelled') NOT NULL DEFAULT 'draft',
  first_name           VARCHAR(100) NOT NULL DEFAULT '',
  last_name            VARCHAR(100) NOT NULL DEFAULT '',
  email                VARCHAR(255) NOT NULL DEFAULT '',
  wechat_id            VARCHAR(100) NULL,
  team                 VARCHAR(40)  NULL,
  donation_amount      DECIMAL(10,2) NOT NULL DEFAULT 0,
  -- frozen at checkout; the webhook verifies Stripe's amount_total against total
  ticket_total         DECIMAL(10,2) NULL,
  total                DECIMAL(10,2) NULL,
  stripe_session_id    VARCHAR(255) NULL,
  checkout_expires_at  DATETIME     NULL,
  payment_intent_id    VARCHAR(100) NULL,
  paid_at              DATETIME     NULL,
  waitlisted_at        DATETIME     NULL,
  resume_email_sent_at DATETIME     NULL,
  created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gala_orders_token (resume_token_hash),
  UNIQUE KEY uq_gala_orders_session (stripe_session_id),
  KEY idx_gala_orders_event_status (event_id, status),
  KEY idx_gala_orders_owner (owner_member_id),
  CONSTRAINT fk_gala_orders_event  FOREIGN KEY (event_id)        REFERENCES gala_events(id),
  CONSTRAINT fk_gala_orders_parent FOREIGN KEY (parent_order_id) REFERENCES gala_orders(order_id),
  CONSTRAINT fk_gala_orders_owner  FOREIGN KEY (owner_member_id) REFERENCES members(MemberID) ON DELETE SET NULL,
  CONSTRAINT chk_gala_orders_donation CHECK (donation_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── 3. gala_attendees ───────────────────────────────────────────────────────
-- member_id holds only a VERIFIED MemberID (ID + last name matched); a typed
-- but unverified ID is never stored here, and such an attendee pays the
-- non-member price.
CREATE TABLE IF NOT EXISTS gala_attendees (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  order_id       VARCHAR(20)  NOT NULL,
  position       TINYINT      NOT NULL,
  is_registrant  TINYINT(1)   NOT NULL DEFAULT 0,
  first_name     VARCHAR(100) NOT NULL,
  last_name      VARCHAR(100) NOT NULL,
  member_id      VARCHAR(10)  NULL,
  price_type     ENUM('member','nonmember') NOT NULL,
  price          DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_gala_attendee_pos (order_id, position),
  KEY idx_gala_attendee_member (member_id),
  CONSTRAINT fk_gala_attendees_order  FOREIGN KEY (order_id)  REFERENCES gala_orders(order_id) ON DELETE CASCADE,
  CONSTRAINT fk_gala_attendees_member FOREIGN KEY (member_id) REFERENCES members(MemberID) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── 4. Seed: 2027 gala ──────────────────────────────────────────────────────
-- INSERT IGNORE so a re-run never overwrites prices an admin has edited.
INSERT IGNORE INTO gala_events
  (slug, title_en, title_zh, event_date, registration_deadline, capacity,
   member_price, nonmember_price, max_guests, status)
VALUES
  ('gala-2027', 'Misty Mountain Runners 2027 Annual Gala', '岚山跑团 2027 年会',
   '2027-02-13', '2027-01-15', 250, 60.00, 70.00, 6, 'open');

-- ── 5. Self-registration (audit trail + prevents re-runs) ───────────────────
INSERT INTO schema_migrations (version, description, executed_at)
VALUES ('V041', 'Gala registration: gala_events, gala_orders, gala_attendees + gala-2027 seed', NOW())
ON DUPLICATE KEY UPDATE executed_at = NOW();
