// ============================================================
// lib/gala-refunds-shared.ts — client-safe pricing for cancelling and editing a
// PAID gala registration (decided 12-04). Re-exported by lib/gala-shared.ts.
// Same rule for the page preview and the server; integer cents throughout.
// ============================================================

import { toCents } from './gala-shared'

/** Off since 12-07: the club keeps a $0 Stripe balance, so there is nothing to refund from. Paid guests can only be replaced. */
export const GALA_REFUNDS_ENABLED = false

/** Flat processing fee kept from every refund, whatever its size. */
export const GALA_REFUND_FEE = 5

export type GalaRefundStatus = 'pending' | 'succeeded' | 'failed' | 'simulated' | 'none'

export interface GalaRefundView {
  createdAt: string
  people:    number
  amount:    number
  status:    GalaRefundStatus
}

/** What the caller asks to cancel: everyone, or some guests by (orderId, position). */
export type GalaCancelRequest =
  | { all: true }
  | { all?: false; attendees: { orderId: string; position: number }[] }

export interface GalaCancelResult {
  people:  number
  gross:   number
  fee:     number
  refund:  number
  /** 'none' when the tickets were worth no more than the fee */
  status:  GalaRefundStatus
  all:     boolean
  /** a guest change worth less than before: the difference kept as a donation (no refunds) */
  kept?:   number
}

/**
 * Refund for cancelling tickets worth `gross`: the tickets minus the flat fee,
 * never below zero. The donation is never part of `gross`.
 */
export function refundFor(gross: number): { gross: number; fee: number; refund: number } {
  const g = Math.max(0, toCents(gross))
  const fee = Math.min(g, toCents(GALA_REFUND_FEE))
  return { gross: g / 100, fee: fee / 100, refund: (g - fee) / 100 }
}

/**
 * Split one refund across the paid orders it touches (a root order and
 * top-ups each have their own card payment). Two things are kept back, in
 * this order, largest order first:
 *   creditUsed — removed tickets' value that paid for guests added in the
 *                same edit (it stays with the club as their ticket money)
 *   fee        — GALA_REFUND_FEE, once per refund
 * Each order is refunded at most what it paid for the removed tickets.
 * Integer cents throughout.
 */
export function allocateRefund(
  groups: { orderId: string; gross: number }[], creditUsed = 0
): { orderId: string; gross: number; fee: number; amount: number }[] {
  const sorted = [...groups].sort((a, b) => toCents(b.gross) - toCents(a.gross))
  const left = new Map(sorted.map(g => [g.orderId, toCents(g.gross)]))
  const take = (cents: number) => {
    const taken = new Map<string, number>()
    for (const g of sorted) {
      const n = Math.min(left.get(g.orderId)!, cents)
      cents -= n
      left.set(g.orderId, left.get(g.orderId)! - n)
      taken.set(g.orderId, n)
    }
    return taken
  }
  take(toCents(creditUsed))
  const fees = take(toCents(GALA_REFUND_FEE))
  return groups.map(g => ({
    orderId: g.orderId, gross: g.gross,
    fee: (fees.get(g.orderId) ?? 0) / 100, amount: (left.get(g.orderId) ?? 0) / 100,
  }))
}

/**
 * One edit to a PAID registration: guests added and guests REPLACED together,
 * settled as a single difference. NO REFUNDS (decided 12-07 — the club keeps a
 * $0 Stripe balance, so there is nothing to refund from):
 *   net > 0  → 'pay':  card charge of the difference (+ donation), no fee;
 *                      the replaced guests leave when the payment confirms
 *   net ≤ 0  → 'even': nothing charged (a donation alone is still charged → 'pay').
 *                      A negative difference is `kept` by the club as a donation.
 * `creditUsed` is the part of the replaced tickets' value that pays for the
 * added guests — what the added guests' order records instead of card money.
 * `refund` and `fee` are always 0; kept for older callers and history views.
 */
export interface ChangeTotals {
  kind: 'pay' | 'even'
  addTotal: number; removeTotal: number; donation: number
  creditUsed: number; charge: number; fee: number; refund: number
  /** replaced-ticket value not used by the added guests — kept as a donation, never refunded */
  kept: number
}

export function changeTotals(
  added: { price: number }[], removed: { price: number }[], donation = 0
): ChangeTotals {
  const add = added.reduce((s, a) => s + toCents(a.price), 0)
  const rem = removed.reduce((s, a) => s + toCents(a.price), 0)
  const don = toCents(Math.max(0, donation || 0))
  const net = add - rem
  const creditUsed = Math.min(add, rem)
  const charge = Math.max(0, net) + don
  return { kind: charge > 0 ? 'pay' : 'even', addTotal: add / 100, removeTotal: rem / 100, donation: don / 100,
           creditUsed: creditUsed / 100, charge: charge / 100, fee: 0, refund: 0, kept: Math.max(0, -net) / 100 }
}

/** Guests can be REPLACED, not removed: an edit may take out at most as many guests as it adds. */
export function replacementsOk(addedCount: number, removedCount: number): boolean {
  return removedCount <= addedCount
}
