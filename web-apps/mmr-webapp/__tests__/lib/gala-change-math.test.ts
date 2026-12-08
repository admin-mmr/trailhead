/**
 * Editing a PAID gala registration — the pricing rule, every permutation.
 * changeTotals() is the one function the page preview, the save checks,
 * checkout and the instant settle all use, so these cases are the contract.
 * NO REFUNDS (decided 12-07):
 *   net > 0  → pay the difference (+ donation), no fee
 *   net ≤ 0  → nothing to pay (a donation alone is still charged); a negative
 *              difference is `kept` as a donation — refund and fee are always 0
 * Removing without replacing is refused by replacementsOk(), not by the math.
 * Prices as configured for 2027: member $60, non-member $70.
 */

import { allocateRefund, changeTotals, replacementsOk } from '@/lib/gala-shared'

const M = { price: 60 } // member ticket
const N = { price: 70 } // non-member ticket

type Case = [
  label: string, added: { price: number }[], removed: { price: number }[], donation: number,
  expected: { kind: 'pay' | 'even'; charge: number; kept: number; creditUsed: number },
]

const CASES: Case[] = [
  // add only — a plain top-up
  ['add a member',                        [M],       [],        0, { kind: 'pay',  charge: 60,  kept: 0,  creditUsed: 0 }],
  ['add a non-member',                    [N],       [],        0, { kind: 'pay',  charge: 70,  kept: 0,  creditUsed: 0 }],
  ['add a member and a non-member',       [M, N],    [],        0, { kind: 'pay',  charge: 130, kept: 0,  creditUsed: 0 }],
  // one-for-one swaps
  ['swap member for member',              [M],       [M],       0, { kind: 'even', charge: 0,   kept: 0,  creditUsed: 60 }],
  ['swap non-member for non-member',      [N],       [N],       0, { kind: 'even', charge: 0,   kept: 0,  creditUsed: 70 }],
  ['non-member replaces a member',        [N],       [M],       0, { kind: 'pay',  charge: 10,  kept: 0,  creditUsed: 60 }],
  ['member replaces a non-member',        [M],       [N],       0, { kind: 'even', charge: 0,   kept: 10, creditUsed: 60 }],
  // more added than replaced
  ['add 3 (m,m,n), replace non-member',   [M, M, N], [N],       0, { kind: 'pay',  charge: 120, kept: 0,  creditUsed: 70 }],
  ['add 2 non-members, replace member',   [N, N],    [M],       0, { kind: 'pay',  charge: 80,  kept: 0,  creditUsed: 60 }],
  // several each way
  ['2 members replace m + n',             [M, M],    [M, N],    0, { kind: 'even', charge: 0,   kept: 10, creditUsed: 120 }],
  ['2 non-members replace 2 members',     [N, N],    [M, M],    0, { kind: 'pay',  charge: 20,  kept: 0,  creditUsed: 120 }],
  ['m + n replace n + m (reordered)',     [M, N],    [N, M],    0, { kind: 'even', charge: 0,   kept: 0,  creditUsed: 130 }],
  // donations
  ['add a member + $10 contribution',     [M],       [],        10, { kind: 'pay', charge: 70,  kept: 0,  creditUsed: 0 }],
  ['even swap + $25 contribution',        [M],       [M],       25, { kind: 'pay', charge: 25,  kept: 0,  creditUsed: 60 }],
  ['pay-difference swap + $5',            [N],       [M],       5,  { kind: 'pay', charge: 15,  kept: 0,  creditUsed: 60 }],
  ['cheaper swap + $25 contribution',     [M],       [N],       25, { kind: 'pay', charge: 25,  kept: 10, creditUsed: 60 }],
  ['contribution only, no guests',        [],        [],        40, { kind: 'pay', charge: 40,  kept: 0,  creditUsed: 0 }],
]

describe('changeTotals — every add/replace permutation, no refunds', () => {
  it.each(CASES)('%s', (_label, added, removed, donation, expected) => {
    expect(changeTotals(added, removed, donation)).toMatchObject({ ...expected, refund: 0, fee: 0 })
  })

  it.each(CASES)('%s — money balances: charge − kept = added + donation − removed', (_l, added, removed, donation) => {
    const r = changeTotals(added, removed, donation)
    const add = added.reduce((s, a) => s + a.price, 0)
    const rem = removed.reduce((s, a) => s + a.price, 0)
    expect(r.charge - r.kept).toBe(add + donation - rem)
  })

  it('never refunds, whatever is taken out', () => {
    expect(changeTotals([], [M, N])).toMatchObject({ kind: 'even', charge: 0, refund: 0, fee: 0, kept: 130 })
  })

  it('is exact to the cent (no float drift)', () => {
    expect(changeTotals([{ price: 0.1 }, { price: 0.2 }], [], 0).charge).toBe(0.3)
    expect(changeTotals([], [{ price: 70.1 }, { price: 60.2 }]).kept).toBe(130.3)
  })

  it('an empty edit is even and moves no money', () => {
    expect(changeTotals([], [], 0)).toMatchObject({ kind: 'even', charge: 0, fee: 0, refund: 0, kept: 0 })
  })
})

describe('replacementsOk — paid guests are replaced, never just removed', () => {
  it.each([
    [0, 0, true], [1, 0, true], [1, 1, true], [3, 1, true], [2, 2, true],
    [0, 1, false], [1, 2, false],
  ])('added %i, replaced %i → %s', (added, removed, ok) => {
    expect(replacementsOk(added, removed)).toBe(ok)
  })
})

describe('allocateRefund — where the refund comes from', () => {
  it('a plain removal across two card payments: $5 taken once, from the larger', () => {
    expect(allocateRefund([{ orderId: 'root', gross: 70 }, { orderId: 'top', gross: 60 }])).toEqual([
      { orderId: 'root', gross: 70, fee: 5, amount: 65 },
      { orderId: 'top', gross: 60, fee: 0, amount: 60 },
    ])
  })

  it('removed value that paid for added guests is kept first, then the fee', () => {
    // remove n (root) + m (top-up), add m: refund = 130 − 60 − 5 = 65
    const out = allocateRefund([{ orderId: 'root', gross: 70 }, { orderId: 'top', gross: 60 }], 60)
    expect(out).toEqual([
      { orderId: 'root', gross: 70, fee: 5, amount: 5 },
      { orderId: 'top', gross: 60, fee: 0, amount: 60 },
    ])
    expect(out.reduce((s, o) => s + o.amount, 0)).toBe(65)
  })

  it('credit larger than the biggest order spills into the next one', () => {
    const out = allocateRefund([{ orderId: 'a', gross: 70 }, { orderId: 'b', gross: 60 }], 100)
    expect(out).toEqual([
      { orderId: 'a', gross: 70, fee: 0, amount: 0 },
      { orderId: 'b', gross: 60, fee: 5, amount: 25 },
    ])
  })

  it('never refunds an order more than its removed tickets', () => {
    for (const credit of [0, 10, 60, 70, 125, 130]) {
      for (const o of allocateRefund([{ orderId: 'a', gross: 70 }, { orderId: 'b', gross: 60 }], credit)) {
        expect(o.amount + o.fee).toBeLessThanOrEqual(o.gross)
        expect(o.amount).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
