// ============================================================
// lib/payouts/stripe.ts — read-only Stripe calls for /admin/payouts
//
// Only reads (payouts.list/retrieve, balanceTransactions.list). Nothing
// here can move money. Callers MUST have checked the admin role.
// ============================================================

import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'
import { matchPaymentIntents, matchRefunds } from '@/lib/db/payout-matches'
import {
  attachMatches, toPayoutLine, toPayoutSummary,
  type PayoutLine, type PayoutRow, type PayoutSummary,
} from './breakdown'

export const PAYOUTS_PAGE_SIZE = 25
/** A payout has a few dozen lines at most for this club; stop well before a runaway. */
const MAX_LINES = 1000

const PAYOUT_ID = /^po_[A-Za-z0-9]+$/
export const isPayoutId = (s: string) => PAYOUT_ID.test(s)

export async function listPayouts(startingAfter?: string): Promise<{ payouts: PayoutSummary[]; hasMore: boolean }> {
  const params: Stripe.PayoutListParams = { limit: PAYOUTS_PAGE_SIZE, expand: ['data.destination'] }
  if (startingAfter && isPayoutId(startingAfter)) params.starting_after = startingAfter
  const res = await getStripe().payouts.list(params)
  return { payouts: res.data.map(toPayoutSummary), hasMore: res.has_more }
}

export async function getPayoutBreakdown(id: string): Promise<{ payout: PayoutSummary; rows: PayoutRow[] }> {
  const stripe = getStripe()
  const payout = toPayoutSummary(await stripe.payouts.retrieve(id, { expand: ['destination'] }))

  const lines: PayoutLine[] = []
  // `payout=` filtering only works for automatic payouts — which is what this account uses.
  for await (const bt of stripe.balanceTransactions.list({ payout: id, limit: 100, expand: ['data.source'] })) {
    const line = toPayoutLine(bt)
    if (line) lines.push(line)
    if (lines.length >= MAX_LINES) break
  }

  const pis = Array.from(new Set(lines.map(l => l.paymentIntentId).filter((x): x is string => !!x)))
  const res = Array.from(new Set(lines.map(l => l.refundId).filter((x): x is string => !!x)))
  const [byPi, byRefund] = await Promise.all([matchPaymentIntents(pis), matchRefunds(res)])
  return { payout, rows: attachMatches(lines, byPi, byRefund) }
}
