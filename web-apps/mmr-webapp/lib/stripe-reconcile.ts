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
import { groupPayout, type StripePayout } from '@/lib/stripe-reconcile-payouts'
import {
  makeContext, reconcile, type BookingLine, type GalaOrderRef, type GalaRefundRef, type ReconReport, type StripeTxn,
} from '@/lib/stripe-reconcile-shared'

/** Hard stop on paging — a club month is a few dozen transactions. */
const MAX_TXNS = 5000
const MAX_PAYOUTS = 100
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

async function listStripeTxns(params: Stripe.BalanceTransactionListParams): Promise<StripeTxn[]> {
  const out: StripeTxn[] = []
  for await (const bt of getStripe().balanceTransactions.list({ ...params, limit: 100, expand: ['data.source'] })) {
    out.push(flattenTxn(bt))
    if (out.length >= MAX_TXNS) break
  }
  return out
}

/** Payouts that ARRIVED in the range — the dates on the bank statement. */
async function listPayouts(gte: number, lt: number): Promise<Array<{ payout: StripePayout; txns: StripeTxn[] | null }>> {
  const payouts: StripePayout[] = []
  for await (const po of getStripe().payouts.list({ arrival_date: { gte, lt }, limit: 100 })) {
    payouts.push({
      id: po.id, amountCents: po.amount, arrivalDate: po.arrival_date, status: po.status,
      automatic: po.automatic, description: po.description ?? null,
    })
    if (payouts.length >= MAX_PAYOUTS) break
  }
  // Stripe itemises automatic payouts only; a failed lookup just leaves the
  // payout un-itemised rather than failing the whole report.
  return Promise.all(payouts.map(async payout => {
    if (!payout.automatic) return { payout, txns: null }
    try {
      return { payout, txns: await listStripeTxns({ payout: payout.id }) }
    } catch (err) {
      console.error(`[stripe-reconcile] payout ${payout.id} contents unavailable:`, err)
      return { payout, txns: null }
    }
  }))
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

interface Lookups {
  bookings: BookingLine[]; galaOrders: GalaOrderRef[]; galaRefunds: GalaRefundRef[]; webhookStatus: Map<string, string>
}

/** Bookings, gala orders/refunds and refused webhook events for these Stripe ids. */
async function loadLookups(pis: string[], refundIds: string[]): Promise<Lookups> {
  const out: Lookups = { bookings: [], galaOrders: [], galaRefunds: [], webhookStatus: new Map() }
  if (pis.length) {
    const [lines] = await pool.query<RowDataPacket[]>(`${LINE_SQL} WHERE p.TransactionNumber IN (?)`, [pis])
    out.bookings = lines.map(toLine)
    const [orders] = await pool.query<RowDataPacket[]>(
      `SELECT o.order_id, o.payment_intent_id, e.slug
         FROM gala_orders o JOIN gala_events e ON e.id = o.event_id
        WHERE o.payment_intent_id IN (?)`, [pis])
    out.galaOrders = orders.map(o => ({ paymentIntentId: o.payment_intent_id, orderId: o.order_id, eventSlug: o.slug }))
    const [events] = await pool.query<RowDataPacket[]>(
      `SELECT payment_intent_id, status FROM stripe_events WHERE payment_intent_id IN (?) AND status <> 'processed'`, [pis])
    for (const e of events) out.webhookStatus.set(e.payment_intent_id, e.status)
  }
  if (refundIds.length) {
    const [refs] = await pool.query<RowDataPacket[]>(
      `SELECT stripe_refund_id, order_id, amount FROM gala_refunds WHERE stripe_refund_id IN (?)`, [refundIds])
    out.galaRefunds = refs.map(r => ({ stripeRefundId: r.stripe_refund_id, orderId: r.order_id, amountCents: cents(r.amount) }))
  }
  return out
}

const uniq = (xs: Array<string | null>) => Array.from(new Set(xs.filter((x): x is string => !!x)))

export async function buildReconciliation(from: string, to: string): Promise<ReconReport> {
  const gte = nyDateToUnix(from)
  const lt  = nyDateToUnix(to) + DAY  // `to` is inclusive
  if (lt <= gte) throw Object.assign(new Error('"from" must be on or before "to"'), { status: 400 })
  if (lt - gte > 400 * DAY) throw Object.assign(new Error('Range is limited to 400 days'), { status: 400 })

  // Pad a day each side so a payment booked near midnight (DB dates are UTC)
  // still finds its Stripe row for the reverse check.
  const [padded, payouts] = await Promise.all([
    listStripeTxns({ created: { gte: gte - DAY, lt: lt + DAY } }),
    listPayouts(gte, lt),
  ])
  const txns = padded.filter(t => t.created >= gte && t.created < lt)
  const knownPaymentIntents = new Set(uniq(padded.map(t => t.paymentIntentId)))
  const mode = isStripeTestMode() ? 'test' : 'live'

  // A payout can carry charges from before the range, so look those up too.
  const all = txns.concat(...payouts.map(p => p.txns ?? []))
  const lookups = await loadLookups(uniq(all.map(t => t.paymentIntentId)), uniq(all.map(t => t.refundId)))

  // Reverse check: card money our DB says arrived in this range. The ledger
  // row's PaymentMethod carries the mode ('Stripe' vs 'Stripe (TEST)').
  const [inRange] = await pool.query<RowDataPacket[]>(
    `${LINE_SQL} JOIN gmail_transactions g ON g.TransactionNumber = p.TransactionNumber
      WHERE g.PaymentMethod = ? AND g.TransactionDate >= ? AND g.TransactionDate <= ?`,
    [mode === 'live' ? 'Stripe' : 'Stripe (TEST)', from, to])

  const report = reconcile({ from, to, mode, txns, knownPaymentIntents, bookedInRange: inRange.map(toLine), ...lookups })
  const ctx = makeContext(lookups.bookings, lookups.galaOrders, lookups.galaRefunds, lookups.webhookStatus)
  report.payouts = payouts
    .map(p => groupPayout(p.payout, p.txns, ctx))
    .sort((a, b) => b.arrivalDate - a.arrivalDate)
  return report
}
