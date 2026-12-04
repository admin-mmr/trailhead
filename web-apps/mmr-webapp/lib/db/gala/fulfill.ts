// ============================================================
// lib/db/gala/fulfill.ts — book a paid gala order (called by the Stripe webhook)
//
// Runs INSIDE the webhook's transaction, after the stripe_events idempotency
// row and the gmail_transactions ledger row are written. Splits the one Stripe
// charge into two payments rows against that ledger row:
//   'Gala Ticket' — the ticket money
//   'Donation'    — the optional extra contribution (only if > 0), so it shows
//                   up wherever every other donation does
// trg_payments_limit_check_insert guarantees the two never exceed the charge.
// Neither PaymentType contains 'membership', so the membership-renewal trigger
// never fires for gala money.
// ============================================================

import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { toCents } from '@/lib/gala-shared'
import { applyPaidRemovals } from './change'

export const GALA_PAYMENT_TYPE = 'Gala Ticket'
export const GALA_METADATA_KIND = 'Gala'

export interface FulfillGalaInput {
  orderId:         string
  sessionId:       string
  paymentIntentId: string
  amountCents:     number
}

export type FulfillGalaResult =
  | { ok: true; orderId: string; alreadyPaid: boolean }
  | { ok: false; reason: 'order_not_found' | 'session_mismatch' | 'amount_mismatch' | 'test_event' }

export async function fulfillGalaOrder(conn: PoolConnection, input: FulfillGalaInput): Promise<FulfillGalaResult> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT o.order_id, o.status, o.stripe_session_id, o.owner_member_id, o.ticket_total,
            o.total, o.donation_amount, e.slug, e.is_test,
            (SELECT a.member_id FROM gala_attendees a
              WHERE a.order_id = o.order_id AND a.is_registrant = 1 LIMIT 1) AS registrant_member_id
       FROM gala_orders o JOIN gala_events e ON e.id = o.event_id
      WHERE o.order_id = ? FOR UPDATE`,
    [input.orderId])
  const o = rows[0]
  if (!o) return { ok: false, reason: 'order_not_found' }
  // Test-run events never open Stripe; real money must never book against one.
  if (Number(o.is_test) === 1) return { ok: false, reason: 'test_event' }
  // Only the session this order handed out can pay for it — a stale or forged
  // metadata.galaOrderId on some other session is refused.
  if (o.stripe_session_id !== input.sessionId) return { ok: false, reason: 'session_mismatch' }
  if (o.status === 'paid') return { ok: true, orderId: o.order_id, alreadyPaid: true }
  if (toCents(Number(o.total)) !== input.amountCents) return { ok: false, reason: 'amount_mismatch' }

  const memberId: string | null = o.owner_member_id ?? o.registrant_member_id ?? null
  const donation = Number(o.donation_amount)
  // Card money for tickets = total − donation. For an edit that also removed
  // guests this is the DIFFERENCE (ticket_total − credit_amount), never the
  // added tickets' full price, so ticket money is not counted twice.
  const ticket   = (toCents(Number(o.total)) - toCents(donation)) / 100
  const note     = `Gala ${o.slug} · order ${o.order_id}`

  if (ticket > 0) {
    await conn.execute(
      `INSERT INTO payments
         (PaymentID, MemberID, TransactionNumber, PaymentType, Amount, SubmissionID, Notes, Source, UpdatedAt)
       VALUES (REPLACE(UUID(), '-', ''), ?, ?, ?, ?, NULL, ?, 'stripe_gala', NOW())`,
      [memberId, input.paymentIntentId, GALA_PAYMENT_TYPE, ticket, note])
  }
  if (donation > 0) {
    await conn.execute(
      `INSERT INTO payments
         (PaymentID, MemberID, TransactionNumber, PaymentType, Amount, SubmissionID, Notes, Source, UpdatedAt)
       VALUES (REPLACE(UUID(), '-', ''), ?, ?, 'Donation', ?, NULL, ?, 'stripe_gala', NOW())`,
      [memberId, input.paymentIntentId, donation, `${note} · extra contribution`])
  }

  await conn.execute(
    `UPDATE gala_orders
        SET status = 'paid', paid_at = UTC_TIMESTAMP(), payment_intent_id = ?, checkout_expires_at = NULL
      WHERE order_id = ?`,
    [input.paymentIntentId, input.orderId])
  // An edit's removals take effect only now that the difference is paid.
  await applyPaidRemovals(conn, input.orderId)

  return { ok: true, orderId: o.order_id, alreadyPaid: false }
}
