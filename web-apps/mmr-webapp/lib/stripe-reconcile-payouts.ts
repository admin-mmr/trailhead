// ============================================================
// lib/stripe-reconcile-payouts.ts — itemise a Stripe payout (pure, client-safe).
//
// A payout is ONE deposit on the bank statement (or one "automatic balance
// transfer" into a Stripe financial account) carrying the NET of many
// charges. Stripe lists exactly which balance transactions an automatic
// payout settled (balanceTransactions.list({ payout })), so each deposit can
// be traced back to the memberships / gala orders inside it.
// ============================================================

import { matchTxn, type MatchContext, type PayoutGroup, type ReconRow, type StripeTxn } from '@/lib/stripe-reconcile-shared'

export interface StripePayout {
  id:          string
  amountCents: number
  arrivalDate: number
  status:      string
  automatic:   boolean
  description: string | null
}

/**
 * @param txns the payout's balance transactions, or null when Stripe will not
 *             itemise it (manual payouts) or the lookup failed.
 */
export function groupPayout(p: StripePayout, txns: StripeTxn[] | null, ctx: MatchContext): PayoutGroup {
  const base = {
    id: p.id, amountCents: p.amountCents, arrivalDate: p.arrivalDate, status: p.status,
    automatic: p.automatic, description: p.description,
  }
  if (!txns) return { ...base, itemized: false, rows: [], grossCents: 0, feeCents: 0, otherCents: 0, gapCents: 0 }

  // The list includes the payout's own (negative) transaction — not content.
  const contents = txns.filter(t => !t.type.startsWith('payout'))
  const rows: ReconRow[] = []
  let gross = 0, fee = 0, other = 0, net = 0
  for (const t of contents) {
    net += t.netCents
    fee += t.feeCents
    const row = matchTxn(t, ctx)
    if (row) {
      rows.push(row)
      if (row.kind === 'payment') gross += t.amountCents
    } else {
      other += t.netCents
    }
  }
  rows.sort((a, b) => a.txn.created - b.txn.created)
  return { ...base, itemized: true, rows, grossCents: gross, feeCents: fee, otherCents: other, gapCents: p.amountCents - net }
}
