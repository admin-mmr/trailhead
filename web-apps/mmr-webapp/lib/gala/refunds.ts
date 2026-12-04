// ============================================================
// lib/gala/refunds.ts — send gala refunds to Stripe
//
// Rows are written 'pending' by cancelRegistration() (lib/db/gala/cancel.ts)
// in the same transaction that frees the seats; this module runs AFTER that
// commit. Each Stripe refund carries metadata.galaRefundId, which is how a
// retry finds out whether an earlier attempt actually went through (a timeout
// can hide a refund that Stripe did make) — so a retry can never refund twice.
// ============================================================

import { getStripe } from '@/lib/stripe'
import { trackException } from '@/lib/telemetry'
import { getRefund, markRefund, reclaimFailedRefund, GalaError, type RefundRow } from '@/lib/db/gala'
import { toCents } from '@/lib/gala-shared'

/** A refund Stripe already holds for this row, if any (by metadata). */
async function existingStripeRefund(row: RefundRow): Promise<string | null> {
  if (!row.paymentIntentId) return null
  const list = await getStripe().refunds.list({ payment_intent: row.paymentIntentId, limit: 100 })
  const hit = list.data.find(r => r.metadata?.galaRefundId === String(row.id) && r.status !== 'failed' && r.status !== 'canceled')
  return hit?.id ?? null
}

/** Ask Stripe for the refund (unless it already holds one) and record the outcome. Never throws. */
async function issue(row: RefundRow, idempotencyKey: string): Promise<void> {
  try {
    if (!row.paymentIntentId?.startsWith('pi_')) throw new Error(`order ${row.orderId} has no Stripe payment to refund`)
    const already = await existingStripeRefund(row)
    const refundId = already ?? (await getStripe().refunds.create({
      payment_intent: row.paymentIntentId,
      amount:         toCents(row.amount),
      reason:         'requested_by_customer',
      metadata:       { galaRefundId: String(row.id), galaOrderId: row.orderId, galaRootOrderId: row.rootOrderId },
    }, { idempotencyKey })).id
    await markRefund(row.id, { status: 'succeeded', stripeRefundId: refundId })
  } catch (err) {
    await markRefund(row.id, { status: 'failed', error: err instanceof Error ? err.message : String(err) })
    await trackException(err, { area: 'gala_refund', refundId: String(row.id), orderId: row.orderId })
  }
}

/** Send one pending row to Stripe and record the outcome. Never throws. */
export async function sendRefund(id: number): Promise<RefundRow | null> {
  const row = await getRefund(id)
  if (!row || row.status !== 'pending') return row
  await issue(row, `gala-refund-${row.id}`)
  return getRefund(row.id)
}

/** Send every pending row of one cancellation, in order. */
export async function sendRefunds(ids: number[]): Promise<RefundRow[]> {
  const out: RefundRow[] = []
  for (const id of ids) {
    const r = await sendRefund(id)
    if (r) out.push(r)
  }
  return out
}

/**
 * Admin retry of a FAILED refund. Stripe is checked first (see top): if the
 * earlier attempt did go through, the row is simply marked succeeded.
 * The retry uses a fresh idempotency key — Stripe replays a stored error for
 * a reused key, so the original key could never succeed.
 */
export async function retryRefund(id: number, eventId: number): Promise<RefundRow | null> {
  const row = await getRefund(id)
  if (!row || row.eventId !== eventId) throw new GalaError(404, { en: 'Refund not found', zh: '找不到此退款。' })
  if (!(await reclaimFailedRefund(id))) {
    throw new GalaError(409, { en: 'Only a failed refund can be retried.', zh: '只能重试失败的退款。' }, 'not_failed')
  }
  await issue(row, `gala-refund-${row.id}-retry-${Date.now()}`)
  return getRefund(id)
}
