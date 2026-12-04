// ============================================================
// lib/gala-refunds-shared.ts — client-safe pricing for cancelling and editing a
// PAID gala registration (decided 12-04). Re-exported by lib/gala-shared.ts.
// Same rule for the page preview and the server; integer cents throughout.
// ============================================================

import { toCents } from './gala-shared'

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
 * One edit to a PAID registration: guests added and guests removed together,
 * settled as a single difference (decided 12-04).
 *   net > 0  → 'pay':    card charge of the difference (+ donation), NO fee;
 *                         the removals take effect when the payment confirms
 *   net = 0  → 'even':   a swap; nothing charged, no fee (a donation alone is still charged → 'pay')
 *   net < 0  → 'refund': difference minus GALA_REFUND_FEE back to the card
 *                         (never below 0); no donation allowed in this edit
 * `creditUsed` is the part of the removed tickets' value that pays for the
 * added guests — what the added guests' order records instead of card money.
 */
export interface ChangeTotals {
  kind: 'pay' | 'even' | 'refund'
  addTotal: number; removeTotal: number; donation: number
  creditUsed: number; charge: number; fee: number; refund: number
}

export function changeTotals(
  added: { price: number }[], removed: { price: number }[], donation = 0
): ChangeTotals {
  const add = added.reduce((s, a) => s + toCents(a.price), 0)
  const rem = removed.reduce((s, a) => s + toCents(a.price), 0)
  const don = toCents(Math.max(0, donation || 0))
  const net = add - rem
  const creditUsed = Math.min(add, rem)
  if (net < 0) {
    const fee = Math.min(-net, toCents(GALA_REFUND_FEE))
    return { kind: 'refund', addTotal: add / 100, removeTotal: rem / 100, donation: don / 100,
             creditUsed: creditUsed / 100, charge: 0, fee: fee / 100, refund: (-net - fee) / 100 }
  }
  const charge = net + don
  return { kind: charge > 0 ? 'pay' : 'even', addTotal: add / 100, removeTotal: rem / 100, donation: don / 100,
           creditUsed: creditUsed / 100, charge: charge / 100, fee: 0, refund: 0 }
}
