// ============================================================
// lib/gala/settle.ts — the "Pay" step for an edit that needs no card payment
//
// An edit to a paid registration that needs no payment (a swap, or one worth
// less — the difference is kept as a donation, no refunds since 12-07) is
// settled at once (settleChange) instead of opening Stripe Checkout; both
// /checkout and /test-pay call this first. Emails never throw.
// ============================================================

import { planOpenChange, settleChange, type GalaCaller, type GalaEventRow } from '@/lib/db/gala'
import type { GalaCancelResult, GalaCartResponse } from '@/lib/gala-shared'
import { buildCartResponse } from './cart-response'
import { sendGalaCancellationEmail, sendGalaPaidEmails } from './notify'
import { sendRefunds } from './refunds'

export type SettledResponse = GalaCartResponse & { ok: true; settled: true; cancellation: GalaCancelResult }

/** Settle the caller's open edit if it needs no payment; null when it does (or there is none). */
export async function settleIfNoPayment(ev: GalaEventRow, caller: GalaCaller): Promise<SettledResponse | null> {
  const plan = await planOpenChange(ev, caller)
  if (!plan || !plan.removed.length || plan.totals.kind === 'pay') return null

  const out = await settleChange(ev, caller)
  const refunds = await sendRefunds(out.pendingRefundIds)
  const status: GalaCancelResult['status'] =
    refunds.some(r => r.status === 'failed') ? 'failed'
      : refunds.some(r => r.status === 'pending') ? 'pending'
      : out.status === 'pending' ? 'succeeded' : out.status
  if (out.added.length) await sendGalaPaidEmails(out.orderId, !ev.isTest)
  await sendGalaCancellationEmail(ev, out)

  return {
    ok: true, settled: true,
    cancellation: { people: out.people, gross: out.gross, fee: out.fee, refund: out.refund, status, all: false, kept: out.kept },
    ...(await buildCartResponse(ev, caller)),
  }
}
