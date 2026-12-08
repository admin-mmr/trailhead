// ============================================================
// lib/payouts/breakdown.ts — pure shaping for /admin/payouts
//
// A Stripe payout is ONE bank deposit that bundles many card payments,
// minus Stripe's fees and any refunds. This file turns the payout's
// balance transactions into one line per payment, labelled with who paid
// and what for (from our own DB), so the treasurer can match the bank
// line without a Stripe login. No I/O here — see ./stripe.ts and
// lib/db/payout-matches.ts.
// ============================================================

import type Stripe from 'stripe'

/** One payment, refund or adjustment inside a payout. Amounts in cents. */
export interface PayoutLine {
  balanceTxId:     string
  type:            string          // Stripe type: charge | payment | refund | payment_refund | adjustment | …
  createdUtc:      string          // ISO
  gross:           number          // cents; negative for refunds
  fee:             number          // cents; Stripe's fee (positive = taken by Stripe)
  net:             number          // cents; gross − fee — what this line adds to the deposit
  paymentIntentId: string | null
  refundId:        string | null
  /** Name/email on the card, from Stripe — present even if our DB has no row. */
  cardName:        string | null
  cardEmail:       string | null
  description:     string | null
}

/** What our DB knows about a payment intent or a refund. */
export interface LineMatch {
  memberId:   string | null
  memberName: string | null
  /** e.g. "Membership", "Gala Ticket $120 + Donation $50", "Gala refund (2 guests)". */
  purpose:    string
  /** Gala order id, if any — links to /admin/gala. */
  galaOrderId: string | null
  galaSlug:    string | null
  /** 'Stripe (TEST)' payments must never appear in a real payout; flag if they do. */
  testMode:   boolean
}

export interface PayoutRow extends PayoutLine {
  match: LineMatch | null
}

export interface PayoutSummary {
  id:          string
  amount:      number         // cents — the bank deposit
  arrivalDate: string         // YYYY-MM-DD (Stripe's arrival_date is a UTC-midnight timestamp)
  createdUtc:  string
  status:      string         // paid | pending | in_transit | canceled | failed
  automatic:   boolean
  bankLabel:   string | null  // "CHASE ····6789"
  failureMessage: string | null
}

function idOf(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null
  return typeof v === 'string' ? v : v.id
}

function isoDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

export function toPayoutSummary(p: Stripe.Payout): PayoutSummary {
  const dest = p.destination
  let bankLabel: string | null = null
  if (dest && typeof dest !== 'string' && 'last4' in dest) {
    const name = 'bank_name' in dest && dest.bank_name ? dest.bank_name : ('brand' in dest ? dest.brand : null)
    bankLabel = `${name ?? 'Account'} ····${dest.last4}`
  }
  return {
    id:          p.id,
    amount:      p.amount,
    arrivalDate: isoDate(p.arrival_date),
    createdUtc:  new Date(p.created * 1000).toISOString(),
    status:      p.status,
    automatic:   p.automatic,
    bankLabel,
    failureMessage: p.failure_message ?? null,
  }
}

/**
 * One balance transaction → one line, or null for the payout's own entry
 * (type 'payout' is the deposit itself, not something inside it).
 * Expects `source` expanded so we can read the payment intent and card name.
 */
export function toPayoutLine(bt: Stripe.BalanceTransaction): PayoutLine | null {
  if (bt.type === 'payout') return null
  const src = bt.source && typeof bt.source !== 'string' ? bt.source : null

  let paymentIntentId: string | null = null
  let refundId: string | null = null
  let cardName: string | null = null
  let cardEmail: string | null = null

  if (src && src.object === 'charge') {
    const ch = src as Stripe.Charge
    paymentIntentId = idOf(ch.payment_intent)
    cardName  = ch.billing_details?.name ?? null
    cardEmail = ch.billing_details?.email ?? ch.receipt_email ?? null
  } else if (src && src.object === 'refund') {
    const re = src as Stripe.Refund
    refundId = re.id
    paymentIntentId = idOf(re.payment_intent)
  }

  return {
    balanceTxId: bt.id,
    type:        bt.type,
    createdUtc:  new Date(bt.created * 1000).toISOString(),
    gross:       bt.amount,
    fee:         bt.fee,
    net:         bt.net,
    paymentIntentId,
    refundId,
    cardName,
    cardEmail,
    description: bt.description ?? null,
  }
}

/** Refund matches win over payment-intent matches (a refund line is a refund, even of a membership). */
export function attachMatches(
  lines: PayoutLine[],
  byPaymentIntent: Map<string, LineMatch>,
  byRefund: Map<string, LineMatch>,
): PayoutRow[] {
  return lines.map(l => {
    let match: LineMatch | null = null
    if (l.refundId && byRefund.has(l.refundId)) match = byRefund.get(l.refundId)!
    else if (l.paymentIntentId && byPaymentIntent.has(l.paymentIntentId)) {
      const m = byPaymentIntent.get(l.paymentIntentId)!
      match = l.refundId ? { ...m, purpose: `Refund of ${m.purpose}` } : m
    }
    return { ...l, match }
  })
}

export interface PayoutTotals {
  gross:    number
  fees:     number
  refunds:  number   // cents, negative or 0
  net:      number
  payments: number   // count of incoming payments
  unmatched: number  // lines with no DB match (worth a look)
}

export function payoutTotals(rows: PayoutRow[]): PayoutTotals {
  const t: PayoutTotals = { gross: 0, fees: 0, refunds: 0, net: 0, payments: 0, unmatched: 0 }
  for (const r of rows) {
    t.net += r.net
    t.fees += r.fee
    if (r.gross < 0) t.refunds += r.gross
    else t.gross += r.gross
    if (r.type === 'charge' || r.type === 'payment') t.payments++
    if (!r.match) t.unmatched++
  }
  return t
}

export function formatCents(c: number): string {
  const sign = c < 0 ? '−' : ''
  return `${sign}$${(Math.abs(c) / 100).toFixed(2)}`
}

const LINE_LABEL: Record<string, string> = {
  charge: 'Payment', payment: 'Payment',
  refund: 'Refund', payment_refund: 'Refund',
  adjustment: 'Adjustment', stripe_fee: 'Stripe fee',
}
export function lineLabel(type: string): string {
  return LINE_LABEL[type] ?? type.replace(/_/g, ' ')
}

function csvCell(v: string | number | null): string {
  const s = v === null ? '' : String(v)
  // Leading = + - @ would run as a formula in Excel (CSV injection) — names come from card holders.
  // Plain numbers ("-5.00") are left alone so refunds stay numeric in Excel.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const dollars = (c: number) => (c / 100).toFixed(2)

/** CSV for the treasurer: one row per line, plus the deposit total. UTF-8 BOM so Excel keeps Chinese names. */
export function payoutCsv(p: PayoutSummary, rows: PayoutRow[]): string {
  const head = ['Payout', 'Arrival date', 'Date (UTC)', 'Kind', 'Member ID', 'Member name',
    'Name on card', 'Card email', 'Purpose', 'Gross', 'Stripe fee', 'Net', 'Payment intent', 'Refund id']
  const out = [head.map(csvCell).join(',')]
  for (const r of rows) {
    out.push([
      p.id, p.arrivalDate, r.createdUtc.slice(0, 10), lineLabel(r.type),
      r.match?.memberId ?? null, r.match?.memberName ?? null,
      r.cardName, r.cardEmail,
      r.match?.purpose ?? r.description ?? null,
      dollars(r.gross), dollars(r.fee), dollars(r.net),
      r.paymentIntentId, r.refundId,
    ].map(csvCell).join(','))
  }
  out.push(['', '', '', 'BANK DEPOSIT', '', '', '', '', '', '', '', dollars(p.amount), '', ''].map(csvCell).join(','))
  return '﻿' + out.join('\r\n') + '\r\n'
}
