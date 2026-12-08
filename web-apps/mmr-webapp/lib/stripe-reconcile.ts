// ============================================================
// lib/stripe-reconcile.ts — build the Stripe ↔ DB reconciliation report
// (server only). Read-only on both sides: lists Stripe balance transactions
// and reads payments / gala_orders / gala_refunds / stripe_events.
// The matching itself lives in lib/stripe-reconcile-shared.ts (pure, tested).
// ============================================================

import type Stripe from 'stripe'
import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { getStripe, isStripeTestMode } from '@/lib/stripe'
import { nyLocalToUtcIso } from '@/lib/gala-time'
import {
  reconcile, type BookingLine, type GalaOrderRef, type GalaRefundRef, type ReconReport, type StripeTxn,
} from '@/lib/stripe-reconcile-shared'

/** Hard stop on paging — a club month is a few dozen transactions. */
const MAX_TXNS = 5000
const DAY = 86400

/** NY calendar date → unix seconds of its midnight in New York. */
export function nyDateToUnix(ymd: string): number {
  const iso = nyLocalToUtcIso(`${ymd}T00:00`)
  if (!iso) throw Object.assign(new Error('Bad date'), { status: 400 })
  return Math.floor(new Date(iso).getTime() / 1000)
}

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === 'string' ? v : v?.id ?? null)

export function flattenTxn(bt: Stripe.BalanceTransaction): StripeTxn {
  const src = bt.source && typeof bt.source === 'object' ? (bt.source as unknown as Record<string, unknown>) : null
  let paymentIntentId: string | null = null
  let refundId: string | null = null
  if (src?.object === 'charge') paymentIntentId = idOf(src.payment_intent as string | { id: string } | null)
  if (src?.object === 'refund') {
    refundId = String(src.id)
    paymentIntentId = idOf(src.payment_intent as string | { id: string } | null)
  }
  return {
    id: bt.id, type: bt.type, created: bt.created, availableOn: bt.available_on, status: bt.status,
    amountCents: bt.amount, feeCents: bt.fee, netCents: bt.net,
    description: bt.description ?? null, paymentIntentId, refundId,
  }
}

async function listStripeTxns(gte: number, lt: number): Promise<StripeTxn[]> {
  const out: StripeTxn[] = []
  const iter = getStripe().balanceTransactions.list({
    created: { gte, lt }, limit: 100, expand: ['data.source'],
  })
  for await (const bt of iter) {
    out.push(flattenTxn(bt))
    if (out.length >= MAX_TXNS) break
  }
  return out
}

const cents = (v: unknown) => Math.round(Number(v) * 100)
const ymd = (v: unknown) =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)

function toLine(r: RowDataPacket): BookingLine {
  const name = `${r.FirstName ?? ''} ${r.LastName ?? ''}`.trim()
  return {
    paymentIntentId: String(r.TransactionNumber), paymentType: String(r.PaymentType ?? ''),
    amountCents: cents(r.Amount), memberId: r.MemberID ?? null, memberName: name || null,
    paymentDate: ymd(r.PaymentDate),
  }
}

const LINE_SQL = `
  SELECT p.TransactionNumber, p.PaymentType, p.Amount, p.MemberID, p.PaymentDate, m.FirstName, m.LastName
    FROM payments p LEFT JOIN members m ON m.MemberID = p.MemberID`

export async function buildReconciliation(from: string, to: string): Promise<ReconReport> {
  const gte = nyDateToUnix(from)
  const lt  = nyDateToUnix(to) + DAY  // `to` is inclusive
  if (lt <= gte) throw Object.assign(new Error('"from" must be on or before "to"'), { status: 400 })
  if (lt - gte > 400 * DAY) throw Object.assign(new Error('Range is limited to 400 days'), { status: 400 })

  // Pad a day each side so a payment booked near midnight (DB dates are UTC)
  // still finds its Stripe row for the reverse check.
  const padded = await listStripeTxns(gte - DAY, lt + DAY)
  const txns = padded.filter(t => t.created >= gte && t.created < lt)
  const knownPaymentIntents = new Set(padded.map(t => t.paymentIntentId).filter((x): x is string => !!x))
  const pis = Array.from(new Set(txns.map(t => t.paymentIntentId).filter((x): x is string => !!x)))
  const refundIds = txns.map(t => t.refundId).filter((x): x is string => !!x)
  const mode = isStripeTestMode() ? 'test' : 'live'

  const bookings: BookingLine[] = []
  const galaOrders: GalaOrderRef[] = []
  const galaRefunds: GalaRefundRef[] = []
  const webhookStatus = new Map<string, string>()

  if (pis.length) {
    const [lines] = await pool.query<RowDataPacket[]>(`${LINE_SQL} WHERE p.TransactionNumber IN (?)`, [pis])
    bookings.push(...lines.map(toLine))
    const [orders] = await pool.query<RowDataPacket[]>(
      `SELECT o.order_id, o.payment_intent_id, e.slug
         FROM gala_orders o JOIN gala_events e ON e.id = o.event_id
        WHERE o.payment_intent_id IN (?)`, [pis])
    galaOrders.push(...orders.map(o => ({ paymentIntentId: o.payment_intent_id, orderId: o.order_id, eventSlug: o.slug })))
    const [events] = await pool.query<RowDataPacket[]>(
      `SELECT payment_intent_id, status FROM stripe_events WHERE payment_intent_id IN (?) AND status <> 'processed'`, [pis])
    for (const e of events) webhookStatus.set(e.payment_intent_id, e.status)
  }
  if (refundIds.length) {
    const [refs] = await pool.query<RowDataPacket[]>(
      `SELECT stripe_refund_id, order_id, amount FROM gala_refunds WHERE stripe_refund_id IN (?)`, [refundIds])
    galaRefunds.push(...refs.map(r => ({ stripeRefundId: r.stripe_refund_id, orderId: r.order_id, amountCents: cents(r.amount) })))
  }

  // Reverse check: card money our DB says arrived in this range. The ledger
  // row's PaymentMethod carries the mode ('Stripe' vs 'Stripe (TEST)').
  const [inRange] = await pool.query<RowDataPacket[]>(
    `${LINE_SQL} JOIN gmail_transactions g ON g.TransactionNumber = p.TransactionNumber
      WHERE g.PaymentMethod = ? AND g.TransactionDate >= ? AND g.TransactionDate <= ?`,
    [mode === 'live' ? 'Stripe' : 'Stripe (TEST)', from, to])

  return reconcile({
    from, to, mode, txns, knownPaymentIntents, bookings, bookedInRange: inRange.map(toLine),
    galaOrders, galaRefunds, webhookStatus,
  })
}
