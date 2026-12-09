// ============================================================
// lib/stripe-reconcile-shared.ts — match Stripe balance transactions to our
// bookings (pure, client-safe: no Stripe SDK, no mysql2).
//
// Every Stripe Checkout payment is booked in `payments` with
// TransactionNumber = PaymentIntent id (membership via sp_link_transaction,
// gala via fulfillGalaOrder: ticket + optional Donation rows). Stripe's
// balance transaction for the same charge carries gross / fee / net, so the
// PaymentIntent id is the join key and the fee is exact per payment.
//
// All money is integer CENTS until it leaves this module's callers.
// ============================================================

export type ReconCategory = 'Membership' | 'Family membership' | 'Gala ticket' | 'Donation' | 'Other'
export const RECON_CATEGORIES: ReconCategory[] = ['Membership', 'Family membership', 'Gala ticket', 'Donation', 'Other']

/** One Stripe balance transaction, flattened by the fetcher. */
export interface StripeTxn {
  id:              string          // txn_…
  type:            string          // charge | payment | refund | payment_refund | payout | …
  created:         number          // unix seconds
  availableOn:     number          // unix seconds
  status:          string          // pending | available
  amountCents:     number          // gross (negative for refunds/payouts)
  feeCents:        number
  netCents:        number
  description:     string | null
  paymentIntentId: string | null   // from the charge / refund source
  refundId:        string | null
}

/** One `payments` row booked against a PaymentIntent. */
export interface BookingLine {
  paymentIntentId: string
  paymentType:     string
  amountCents:     number
  memberId:        string | null
  memberName:      string | null
  paymentDate:     string | null   // YYYY-MM-DD
}

export interface GalaOrderRef { paymentIntentId: string; orderId: string; eventSlug: string }
export interface GalaRefundRef { stripeRefundId: string; orderId: string; amountCents: number }

export type ReconIssue = 'unbooked' | 'amount_mismatch' | 'refund_unknown' | null

export interface ReconLine extends Omit<BookingLine, 'paymentIntentId'> {
  category: ReconCategory
  feeCents: number   // this line's share of the charge's fee
}

export interface ReconRow {
  txn:          StripeTxn
  kind:         'payment' | 'refund'
  lines:        ReconLine[]
  galaOrderId:  string | null
  eventSlug:    string | null
  bookedCents:  number
  issue:        ReconIssue
  /** stripe_events.status when the webhook acknowledged but did not book it */
  webhookStatus: string | null
}

export interface Totals { count: number; grossCents: number; feeCents: number; netCents: number }

export interface ReconReport {
  from:  string
  to:    string
  mode:  'live' | 'test'
  rows:  ReconRow[]
  payments: Totals
  refunds:  Totals
  byCategory: Array<Totals & { category: ReconCategory }>
  /** Money that is not a payment or refund (payouts, Stripe fees, adjustments…) */
  otherByType: Array<{ type: string; count: number; amountCents: number; feeCents: number }>
  /** Booked as card money in our DB in this range but not found in Stripe */
  missingInStripe: Array<BookingLine & { category: ReconCategory }>
  /** Payouts / balance transfers that ARRIVED in the range, with what they contain */
  payouts: PayoutGroup[]
  issueCount: number
}

/** One Stripe payout (one bank-statement deposit) and the transactions in it. */
export interface PayoutGroup {
  id:           string          // po_…
  amountCents:  number          // what lands in the bank
  arrivalDate:  number          // unix seconds
  status:       string          // paid | in_transit | pending | failed | canceled
  automatic:    boolean
  description:  string | null
  /** false when Stripe will not itemise it (manual payouts) */
  itemized:     boolean
  rows:         ReconRow[]      // payments + refunds inside it
  grossCents:   number
  feeCents:     number
  /** net of anything else inside it (Stripe fees, adjustments…) */
  otherCents:   number
  /** amount − Σ net of its contents; 0 when it adds up */
  gapCents:     number
}

const PAYMENT_TYPES = new Set(['charge', 'payment'])
const REFUND_TYPES  = new Set(['refund', 'payment_refund'])

export function categorize(paymentType: string): ReconCategory {
  const t = paymentType.toLowerCase()
  if (t.includes('gala')) return 'Gala ticket'
  if (t.includes('family')) return 'Family membership'
  if (t.includes('membership')) return 'Membership'
  if (t.includes('donation')) return 'Donation'
  return 'Other'
}

/**
 * Split a charge's fee across its booking lines in proportion to their
 * amounts, in whole cents; the rounding remainder goes to the largest line so
 * the shares always add up to the fee exactly.
 */
export function allocateFee(feeCents: number, amounts: number[]): number[] {
  const total = amounts.reduce((s, a) => s + a, 0)
  if (amounts.length === 0) return []
  if (total <= 0) return amounts.map((_, i) => (i === 0 ? feeCents : 0))
  const shares = amounts.map(a => Math.floor((feeCents * a) / total))
  const rest = feeCents - shares.reduce((s, x) => s + x, 0)
  let big = 0
  amounts.forEach((a, i) => { if (a > amounts[big]) big = i })
  shares[big] += rest
  return shares
}

const zero = (): Totals => ({ count: 0, grossCents: 0, feeCents: 0, netCents: 0 })
function add(t: Totals, gross: number, fee: number, net: number) {
  t.count += 1; t.grossCents += gross; t.feeCents += fee; t.netCents += net
}

export interface ReconcileInput {
  from: string
  to:   string
  mode: 'live' | 'test'
  /** Stripe txns created inside [from, to) — these are reported */
  txns: StripeTxn[]
  /** PaymentIntent ids Stripe knows about in a padded window, for the reverse check */
  knownPaymentIntents: Set<string>
  bookings:   BookingLine[]
  /** Bookings dated inside [from, to) whose ledger row says Stripe — reverse check */
  bookedInRange: BookingLine[]
  galaOrders: GalaOrderRef[]
  galaRefunds: GalaRefundRef[]
  webhookStatus: Map<string, string>
}

/** Lookups a Stripe transaction is matched against. */
export interface MatchContext {
  linesByPi:     Map<string, BookingLine[]>
  galaByPi:      Map<string, GalaOrderRef>
  refundById:    Map<string, GalaRefundRef>
  webhookStatus: Map<string, string>
}

export function makeContext(
  bookings: BookingLine[], galaOrders: GalaOrderRef[], galaRefunds: GalaRefundRef[], webhookStatus: Map<string, string>,
): MatchContext {
  const linesByPi = new Map<string, BookingLine[]>()
  for (const b of bookings) {
    const list = linesByPi.get(b.paymentIntentId) ?? []
    list.push(b)
    linesByPi.set(b.paymentIntentId, list)
  }
  return {
    linesByPi,
    galaByPi: new Map(galaOrders.map(g => [g.paymentIntentId, g])),
    refundById: new Map(galaRefunds.map(r => [r.stripeRefundId, r])),
    webhookStatus,
  }
}

/** Match one payment/refund transaction to its bookings; null for any other type. */
export function matchTxn(txn: StripeTxn, ctx: MatchContext): ReconRow | null {
  const pi = txn.paymentIntentId
  const gala = pi ? ctx.galaByPi.get(pi) ?? null : null
  if (PAYMENT_TYPES.has(txn.type)) {
    const booked = pi ? ctx.linesByPi.get(pi) ?? [] : []
    const bookedCents = booked.reduce((s, l) => s + l.amountCents, 0)
    const fees = allocateFee(txn.feeCents, booked.map(l => l.amountCents))
    const lines: ReconLine[] = booked.map((l, i) => ({
      paymentType: l.paymentType, amountCents: l.amountCents, memberId: l.memberId,
      memberName: l.memberName, paymentDate: l.paymentDate,
      category: categorize(l.paymentType), feeCents: fees[i],
    }))
    const issue: ReconIssue = booked.length === 0 ? 'unbooked'
      : bookedCents !== txn.amountCents ? 'amount_mismatch' : null
    return {
      txn, kind: 'payment', lines, galaOrderId: gala?.orderId ?? null, eventSlug: gala?.eventSlug ?? null,
      bookedCents, issue, webhookStatus: pi ? ctx.webhookStatus.get(pi) ?? null : null,
    }
  }
  if (REFUND_TYPES.has(txn.type)) {
    const ref = txn.refundId ? ctx.refundById.get(txn.refundId) ?? null : null
    return {
      txn, kind: 'refund', lines: [], galaOrderId: ref?.orderId ?? gala?.orderId ?? null,
      eventSlug: gala?.eventSlug ?? null, bookedCents: ref ? -ref.amountCents : 0,
      issue: ref ? null : 'refund_unknown', webhookStatus: null,
    }
  }
  return null
}

export function reconcile(input: ReconcileInput): ReconReport {
  const ctx = makeContext(input.bookings, input.galaOrders, input.galaRefunds, input.webhookStatus)
  const rows: ReconRow[] = []
  const payments = zero()
  const refunds = zero()
  const cats = new Map<ReconCategory, Totals>(RECON_CATEGORIES.map(c => [c, zero()]))
  const other = new Map<string, { type: string; count: number; amountCents: number; feeCents: number }>()

  for (const txn of [...input.txns].sort((a, b) => b.created - a.created)) {
    const row = matchTxn(txn, ctx)
    if (!row) {
      const o = other.get(txn.type) ?? { type: txn.type, count: 0, amountCents: 0, feeCents: 0 }
      o.count += 1; o.amountCents += txn.amountCents; o.feeCents += txn.feeCents
      other.set(txn.type, o)
      continue
    }
    rows.push(row)
    if (row.kind === 'refund') { add(refunds, txn.amountCents, txn.feeCents, txn.netCents); continue }

    add(payments, txn.amountCents, txn.feeCents, txn.netCents)
    if (row.lines.length === 0) {
      add(cats.get('Other')!, txn.amountCents, txn.feeCents, txn.netCents)
      continue
    }
    // gross per category = the booked amounts; on a mismatch the gap goes
    // to Other so the category totals still sum to Stripe's gross
    row.lines.forEach(l => {
      const c = cats.get(l.category)!
      c.count += 1; c.grossCents += l.amountCents; c.feeCents += l.feeCents; c.netCents += l.amountCents - l.feeCents
    })
    if (row.bookedCents !== txn.amountCents) {
      const o = cats.get('Other')!
      o.grossCents += txn.amountCents - row.bookedCents; o.netCents += txn.amountCents - row.bookedCents
    }
  }

  const missingInStripe = input.bookedInRange
    .filter(b => !input.knownPaymentIntents.has(b.paymentIntentId))
    .map(b => ({ ...b, category: categorize(b.paymentType) }))

  return {
    from: input.from, to: input.to, mode: input.mode, rows, payments, refunds,
    byCategory: RECON_CATEGORIES.map(c => ({ category: c, ...cats.get(c)! })).filter(c => c.count || c.grossCents),
    otherByType: Array.from(other.values()).sort((a, b) => a.type.localeCompare(b.type)),
    missingInStripe,
    payouts: [],
    issueCount: rows.filter(r => r.issue).length + missingInStripe.length,
  }
}

/** Effective fee rate as a percentage string, e.g. "3.13%". */
export function feeRate(t: Pick<Totals, 'grossCents' | 'feeCents'>): string {
  return t.grossCents > 0 ? `${((t.feeCents / t.grossCents) * 100).toFixed(2)}%` : '—'
}

export const centsToUsd = (c: number) =>
  `${c < 0 ? '−' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Validate a YYYY-MM-DD string (real calendar date). */
export function isYmd(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
