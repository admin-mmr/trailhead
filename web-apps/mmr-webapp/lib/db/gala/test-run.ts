// ============================================================
// lib/db/gala/test-run.ts — rehearsal events (gala_events.is_test = 1)
//
// Volunteers walk through the real flow on a test copy of the event. The
// "payment" step is simulated: the order goes checkout → paid without Stripe,
// and NO payments / gmail_transactions rows are written, so nothing reaches
// the books or the donation records. Everything is guarded on is_test so these
// paths can never complete a real event's order for free.
// ============================================================

import { pool } from '@/lib/db/connection'
import { GalaError, type GalaEventRow } from './types'
import { applyPaidRemovals } from './change'

/** Marker stored in payment_intent_id so a simulated order is obvious in any query. */
export const TEST_PAYMENT_MARKER = 'TEST-NO-PAYMENT'
export const FEEDBACK_MAX = 2000

export function assertTestEvent(ev: GalaEventRow): void {
  if (!ev.isTest) throw new GalaError(404, { en: 'Not found.', zh: '页面不存在。' }, 'not_test')
}

/** Finish a frozen checkout on a TEST event as if paid. Returns false if it was not in checkout. */
export async function completeTestOrder(ev: GalaEventRow, orderId: string): Promise<boolean> {
  assertTestEvent(ev)
  const [res] = await pool.execute(
    `UPDATE gala_orders o JOIN gala_events e ON e.id = o.event_id
        SET o.status = 'paid', o.paid_at = UTC_TIMESTAMP(), o.payment_intent_id = ?,
            o.checkout_expires_at = NULL
      WHERE o.order_id = ? AND o.status = 'checkout' AND e.is_test = 1`,
    [TEST_PAYMENT_MARKER, orderId])
  const done = Number((res as { affectedRows?: number }).affectedRows ?? 0) > 0
  if (done) await applyPaidRemovals(pool, orderId)
  return done
}

export async function saveFeedback(
  ev: GalaEventRow,
  input: { message: string; name?: string | null; orderId?: string | null }
): Promise<void> {
  const message = input.message.trim().slice(0, FEEDBACK_MAX)
  if (!message) throw new GalaError(400, { en: 'Please write some feedback first.', zh: '请先填写反馈内容。' }, 'empty')
  await pool.execute(
    'INSERT INTO gala_feedback (event_id, order_id, name, message) VALUES (?, ?, ?, ?)',
    [ev.id, input.orderId ?? null, input.name?.trim().slice(0, 100) || null, message])
}
